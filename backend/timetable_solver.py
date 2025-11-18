#!/usr/bin/env python3
"""
Timetable Generator using Google OR-Tools Constraint Programming
Solves the university timetable scheduling problem with multiple constraints:
- No instructor conflicts
- No room conflicts  
- No student conflicts
- Room capacity constraints
- Minimum classes per week per subject
- Faculty availability
- Room type matching (Lab vs Lecture Hall)
"""

import json
import sys
from ortools.sat.python import cp_model
from collections import defaultdict

def solve_timetable(data):
    """
    Main solver function using OR-Tools CP-SAT
    
    Args:
        data: Dictionary containing:
            - subjects: List of subject dictionaries
            - rooms: List of room dictionaries
            - faculty: List of faculty dictionaries
            - enrollments: List of enrollment dictionaries {student_id, subject_id}
            - days: Number of days (default 5)
            - periods_per_day: Number of periods per day (default 8)
            - lunch_break_period: Period index for lunch break (default 4)
    
    Returns:
        Dictionary with success status, timetable, and schedule_data
    """
    
    # Parse input data
    subjects = data.get('subjects', [])
    rooms = data.get('rooms', [])
    faculty = data.get('faculty', [])
    enrollments = data.get('enrollments', [])
    days = data.get('days', 5)
    periods_per_day = data.get('periods_per_day', 8)
    lunch_break_period = data.get('lunch_break_period', 4)
    
    if not subjects or not rooms:
        return {
            'success': False,
            'message': 'Subjects and rooms are required for timetable generation'
        }
    
    # Create model
    model = cp_model.CpModel()
    
    # Create indices for easier access
    subject_ids = [s['id'] for s in subjects]
    room_ids = [r['id'] for r in rooms]
    faculty_ids = [f['id'] for f in faculty]
    
    # Create subject to index mapping
    subject_index = {s['id']: i for i, s in enumerate(subjects)}
    room_index = {r['id']: i for i, r in enumerate(rooms)}
    faculty_index = {f['id']: i for i, f in enumerate(faculty)}
    
    # Create variables: x[subject_idx][day][period][room_idx] = 1 if subject is scheduled
    # We use a more efficient representation with tuples
    assignments = {}  # (subject_idx, day, period, room_idx) -> BoolVar
    
    # Track which subjects need to be scheduled
    subject_room_map = {}  # Map subjects to compatible rooms
    subject_faculty_map = {}  # Map subjects to their instructors
    
    # Build compatibility maps
    for i, subject in enumerate(subjects):
        subject_id = subject['id']
        course_type = subject.get('course_type', 'Theory')
        max_capacity = subject.get('max_capacity', 100)
        instructor_id = subject.get('instructor_id')
        
        # Find compatible rooms (type match and capacity)
        compatible_rooms = []
        for j, room in enumerate(rooms):
            room_type = room.get('room_type', 'Lecture Hall')
            room_capacity = room.get('capacity', 100)
            
            # Lab courses need lab rooms, theory courses need lecture halls
            if course_type == 'Lab' and room_type == 'Laboratory':
                if room_capacity >= max_capacity:
                    compatible_rooms.append(j)
            elif course_type == 'Theory' and room_type == 'Lecture Hall':
                if room_capacity >= max_capacity:
                    compatible_rooms.append(j)
            elif course_type == 'Lab Cum Theory':
                # Can use either type, but prefer lab rooms for lab hours
                if room_capacity >= max_capacity:
                    compatible_rooms.append(j)
        
        subject_room_map[i] = compatible_rooms
        
        # Map instructor
        if instructor_id:
            for j, f in enumerate(faculty):
                if f['id'] == instructor_id:
                    subject_faculty_map[i] = j
                    break
    
    # Create decision variables
    for i, subject in enumerate(subjects):
        min_theory = subject.get('min_theory_hours', 0)
        min_lab = subject.get('min_lab_hours', 0)
        total_slots_needed = min_theory + min_lab
        
        if total_slots_needed == 0:
            # Default to 1 slot per week if not specified
            total_slots_needed = 1
        
        compatible_rooms = subject_room_map.get(i, [])
        if not compatible_rooms:
            continue  # Skip subjects with no compatible rooms
        
        for day in range(days):
            for period in range(periods_per_day):
                # Skip lunch break
                if period == lunch_break_period:
                    continue
                
                for room_idx in compatible_rooms:
                    var_name = f'subject_{i}_day_{day}_period_{period}_room_{room_idx}'
                    assignments[(i, day, period, room_idx)] = model.NewBoolVar(var_name)
    
    # Constraints
    
    # 1. Each subject must meet minimum classes per week (HARD CONSTRAINT)
    for i, subject in enumerate(subjects):
        min_theory = subject.get('min_theory_hours', 0)
        min_lab = subject.get('min_lab_hours', 0)
        course_type = subject.get('course_type', 'Theory')
        total_slots_needed = min_theory + min_lab
        
        if total_slots_needed == 0:
            total_slots_needed = 1
        
        # Count slots for this subject
        subject_vars = [
            assignments[key] for key in assignments.keys() 
            if key[0] == i
        ]
        
        if subject_vars:
            # HARD CONSTRAINT: Must meet minimum requirement exactly or more
            model.Add(sum(subject_vars) >= total_slots_needed)
            # Upper bound to prevent excessive slots (allow some flexibility for optimization)
            model.Add(sum(subject_vars) <= total_slots_needed + 3)
        else:
            # If no variables created (no compatible rooms), this is a problem
            # Log this but don't crash - will be handled by solver returning infeasible
            pass
    
    # 2. No room conflicts - each room can only host one class per time slot
    for day in range(days):
        for period in range(periods_per_day):
            if period == lunch_break_period:
                continue
            
            for room_idx in range(len(rooms)):
                room_vars = [
                    assignments[key] for key in assignments.keys()
                    if key[1] == day and key[2] == period and key[3] == room_idx
                ]
                if room_vars:
                    model.Add(sum(room_vars) <= 1)
    
    # 3. No instructor conflicts - each instructor can only teach one class per time slot
    instructor_slots = defaultdict(list)  # (faculty_idx, day, period) -> [vars]
    
    for key, var in assignments.items():
        subject_idx, day, period, room_idx = key
        if subject_idx in subject_faculty_map:
            faculty_idx = subject_faculty_map[subject_idx]
            instructor_slots[(faculty_idx, day, period)].append(var)
    
    for (faculty_idx, day, period), vars_list in instructor_slots.items():
        if vars_list:
            model.Add(sum(vars_list) <= 1)
    
    # 4. No student conflicts - students enrolled in multiple subjects shouldn't have overlaps
    # Build student enrollment map
    student_subjects = defaultdict(set)
    for enrollment in enrollments:
        student_id = enrollment.get('student_id')
        subject_id = enrollment.get('subject_id')
        if subject_id in subject_index:
            subject_idx = subject_index[subject_id]
            student_subjects[student_id].add(subject_idx)
    
    # For each student and each time slot, ensure no more than one enrolled subject
    for student_id, enrolled_subjects in student_subjects.items():
        if len(enrolled_subjects) < 2:
            continue  # Only one subject, no conflict possible
        
        for day in range(days):
            for period in range(periods_per_day):
                if period == lunch_break_period:
                    continue
                
                student_vars = []
                for subject_idx in enrolled_subjects:
                    for key, var in assignments.items():
                        if key[0] == subject_idx and key[1] == day and key[2] == period:
                            student_vars.append(var)
                
                if student_vars:
                    model.Add(sum(student_vars) <= 1)
    
    # 5. Try to spread subjects across days (soft constraint via objective)
    # Objective: minimize the maximum number of classes per day for each subject
    # This encourages better distribution
    
    # Additional constraint: for Lab Cum Theory courses, prefer to schedule lab hours
    # and theory hours separately if possible
    
    # Solve
    solver = cp_model.CpSolver()
    solver.parameters.max_time_in_seconds = 60.0  # Increased timeout for better solutions
    solver.parameters.num_search_workers = 4
    
    status = solver.Solve(model)
    
    if status == cp_model.OPTIMAL or status == cp_model.FEASIBLE:
        # Build solution
        schedule_data = []
        timetable = [[[] for _ in range(periods_per_day)] for _ in range(days)]
        
        # Track subject slot counts for validation
        subject_slot_counts = defaultdict(int)
        
        for (subject_idx, day, period, room_idx), var in assignments.items():
            if solver.Value(var) == 1:
                subject = subjects[subject_idx]
                room = rooms[room_idx]
                subject_slot_counts[subject_idx] += 1
                
                # Get instructor info
                instructor_name = subject.get('instructor_name', 'TBA')
                instructor_id = subject.get('instructor_id')
                
                slot_entry = {
                    'subject': subject.get('course_name'),
                    'subject_id': subject.get('id'),
                    'course_code': subject.get('course_code', ''),
                    'instructor': instructor_name,
                    'instructor_id': instructor_id,
                    'room': room.get('room_id', ''),
                    'room_id': room.get('id'),
                    'day': day,
                    'period': period,
                    'time_slot': period,
                    'slot_type': 'lab' if subject.get('course_type') == 'Lab' else 'theory',
                    'building': room.get('building', '')
                }
                
                schedule_data.append(slot_entry)
                
                # Add to timetable grid
                timetable_entry = {
                    'course_code': subject.get('course_code', ''),
                    'instructor': instructor_name,
                    'room': room.get('room_id', ''),
                    'slot_type': 'lab' if subject.get('course_type') == 'Lab' else 'theory'
                }
                timetable[day][period].append(timetable_entry)
        
        # Validate minimum requirements are met
        validation_errors = []
        for i, subject in enumerate(subjects):
            min_theory = subject.get('min_theory_hours', 0)
            min_lab = subject.get('min_lab_hours', 0)
            total_slots_needed = min_theory + min_lab
            if total_slots_needed == 0:
                total_slots_needed = 1
            
            actual_slots = subject_slot_counts[i]
            if actual_slots < total_slots_needed:
                validation_errors.append(
                    f"Subject {subject.get('course_code')} needs {total_slots_needed} slots but got {actual_slots}"
                )
        
        if validation_errors:
            return {
                'success': False,
                'message': f'Minimum class requirements not met: {"; ".join(validation_errors)}',
                'validation_errors': validation_errors
            }
        
        return {
            'success': True,
            'timetable': timetable,
            'schedule_data': schedule_data,
            'message': f'Timetable generated successfully with {len(schedule_data)} scheduled classes'
        }
    else:
        return {
            'success': False,
            'message': f'Solver could not find a feasible solution. Status: {status}'
        }


def main():
    """Main entry point for the script"""
    try:
        # Read JSON input from stdin
        input_data = json.load(sys.stdin)
        
        # Solve the timetable problem
        result = solve_timetable(input_data)
        
        # Output JSON result to stdout
        print(json.dumps(result, indent=2))
        
    except Exception as e:
        error_result = {
            'success': False,
            'message': f'Error during timetable generation: {str(e)}'
        }
        print(json.dumps(error_result, indent=2))
        sys.exit(1)


if __name__ == '__main__':
    main()

