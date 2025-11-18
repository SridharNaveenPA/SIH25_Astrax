class TimetableGenerator {
  constructor() {
    // JavaScript-only implementation
  }

  async generateMasterTimetable(subjects, rooms, faculty, constraints) {
    // JavaScript-based timetable generation with improved distribution and minimum hours handling
    
    try {
      console.log('Generating timetable using JavaScript implementation...');
      
      const days = 5;
      const slotsPerDay = 8;
      
      // Initialize empty timetable
      const timetable = [];
      for (let day = 0; day < days; day++) {
        const daySlots = [];
        for (let slot = 0; slot < slotsPerDay; slot++) {
          daySlots.push([]);
        }
        timetable.push(daySlots);
      }
      
      const scheduleData = [];
      const subjectNames = Object.keys(subjects);
      const roomNames = Object.keys(rooms).filter(room => rooms[room].room_type === 'Lecture Hall');
      const labRoomNames = Object.keys(rooms).filter(room => rooms[room].room_type === 'Laboratory');
      
      // Better distribution algorithm - spread subjects across days and periods
      const availableSlots = [];
      for (let day = 0; day < days; day++) {
        for (let period = 0; period < slotsPerDay; period++) {
          // Skip lunch break (period 4 = 1:00-2:00 PM)
          if (period !== 4) {
            availableSlots.push({ day, period });
          }
        }
      }
      
      // Shuffle available slots for better distribution
      for (let i = availableSlots.length - 1; i > 0; i--) {
        const j = Math.floor(Math.random() * (i + 1));
        [availableSlots[i], availableSlots[j]] = [availableSlots[j], availableSlots[i]];
      }
      
      // Track used instructor-time combinations to avoid conflicts
      const instructorSchedule = new Map();
      // Track used room-time combinations to avoid conflicts
      const roomSchedule = new Map();
      
      let slotIndex = 0;
      subjectNames.forEach((subjectName, index) => {
        const subject = subjects[subjectName];
        const totalTheoryHours = subject.min_theory_hours || 0;
        const totalLabHours = subject.min_lab_hours || 0;
        
        // Schedule theory hours
        for(let i = 0; i < totalTheoryHours && slotIndex < availableSlots.length; i++) {
          let allocated = false;
          while (!allocated && slotIndex < availableSlots.length) {
            const { day, period } = availableSlots[slotIndex];
            const room = roomNames[index % roomNames.length];
            const instructorKey = `${subject.instructor_id}-${day}-${period}`;
            const roomKey = `${room}-${day}-${period}`;
            
            // Skip if instructor or room already has a class at this time
            if (!instructorSchedule.has(instructorKey) && !roomSchedule.has(roomKey)) {
              instructorSchedule.set(instructorKey, true);
              roomSchedule.set(roomKey, true);
              
              const entry = {
                subject: subjectName,
                course_code: subject.course_code || subjectName,
                instructor: subject.instructor_name || 'TBA',
                instructor_id: subject.instructor_id,
                room: room,
                day: day,
                period: period,
                time_slot: period,
                type: 'theory'
              };
              
              scheduleData.push(entry);
              
              // For the timetable grid, store the entry object
              timetable[day][period] = [{
                course_code: subject.course_code || subjectName,
                instructor: subject.instructor_name || 'TBA',
                room: room,
                slot_type: 'theory'
              }];
              
              allocated = true;
            }
            slotIndex++;
          }
        }
        
        // Schedule lab hours (2-hour blocks)
        for(let i = 0; i < totalLabHours && slotIndex < availableSlots.length - 1; i += 2) {
          let allocated = false;
          while (!allocated && slotIndex < availableSlots.length - 1) {
            const { day: day1, period: period1 } = availableSlots[slotIndex];
            const { day: day2, period: period2 } = availableSlots[slotIndex + 1];
            
            // Check if slots are consecutive on the same day
            if (day1 === day2 && period2 === period1 + 1) {
              const labRoom = labRoomNames[index % labRoomNames.length];
              const instructorKey1 = `${subject.instructor_id}-${day1}-${period1}`;
              const instructorKey2 = `${subject.instructor_id}-${day1}-${period2}`;
              const roomKey1 = `${labRoom}-${day1}-${period1}`;
              const roomKey2 = `${labRoom}-${day1}-${period2}`;
              
              // Skip if instructor or room already has a class in either slot
              if (!instructorSchedule.has(instructorKey1) && !instructorSchedule.has(instructorKey2) &&
                  !roomSchedule.has(roomKey1) && !roomSchedule.has(roomKey2)) {
                
                instructorSchedule.set(instructorKey1, true);
                instructorSchedule.set(instructorKey2, true);
                roomSchedule.set(roomKey1, true);
                roomSchedule.set(roomKey2, true);
                
                const entry = {
                  subject: subjectName,
                  course_code: subject.course_code || subjectName,
                  instructor: subject.instructor_name || 'TBA',
                  instructor_id: subject.instructor_id,
                  room: labRoom,
                  day: day1,
                  period: period1,
                  time_slot: period1,
                  type: 'lab',
                  duration: 2
                };
                
                scheduleData.push(entry);
                
                // For the timetable grid, store the lab entry in both slots
                const labEntry = {
                  course_code: subject.course_code || subjectName,
                  instructor: subject.instructor_name || 'TBA',
                  room: labRoom,
                  slot_type: 'lab'
                };
                
                timetable[day1][period1] = [labEntry];
                timetable[day1][period2] = [labEntry];
                
                allocated = true;
              }
            }
            slotIndex++;
          }
        }
      });
      
      console.log(`Generated ${scheduleData.length} scheduled classes`);
      
      // Validate minimum hours requirements
      const subjectHours = new Map();
      scheduleData.forEach(slot => {
        const key = slot.subject;
        if (!subjectHours.has(key)) {
          subjectHours.set(key, { theory: 0, lab: 0 });
        }
        const hours = subjectHours.get(key);
        if (slot.type === 'lab') {
          hours.lab += slot.duration || 1;
        } else {
          hours.theory += 1;
        }
      });
      
      const unmetRequirements = [];
      subjectNames.forEach(subjectName => {
        const subject = subjects[subjectName];
        const hours = subjectHours.get(subjectName) || { theory: 0, lab: 0 };
        
        if (hours.theory < subject.min_theory_hours) {
          unmetRequirements.push({
            subject: subjectName,
            type: 'theory',
            required: subject.min_theory_hours,
            allocated: hours.theory
          });
        }
        
        if (hours.lab < subject.min_lab_hours) {
          unmetRequirements.push({
            subject: subjectName,
            type: 'lab',
            required: subject.min_lab_hours,
            allocated: hours.lab
          });
        }
      });
      
      if (unmetRequirements.length > 0) {
        console.error('Failed to meet minimum hours requirements:', unmetRequirements);
        return {
          success: false,
          message: 'Failed to meet minimum hours requirements for some subjects',
          unmetRequirements: unmetRequirements
        };
      }
      
      return {
        success: true,
        timetable: timetable,
        schedule_data: scheduleData,
        message: `Timetable generated successfully with ${scheduleData.length} scheduled classes`
      };
      
    } catch (error) {
      console.error('JavaScript timetable generation error:', error);
      return {
        success: false,
        message: `Error generating timetable: ${error.message}`
      };
    }
  }

  generateStudentTimetable(masterTimetable, studentId, enrolledSubjects) {
    const studentTimetable = [];
    
    // Initialize empty timetable grid
    for (let day = 0; day < 5; day++) {
      studentTimetable[day] = [];
      for (let slot = 0; slot < 8; slot++) {
        studentTimetable[day][slot] = null;
      }
    }

    // Fill student timetable based on enrolled subjects
    masterTimetable.forEach((daySchedule, dayIndex) => {
      daySchedule.forEach((slotContent, slotIndex) => {
        if (slotContent && slotContent.length > 0) {
          slotContent.forEach(entry => {
            const courseMatch = entry.match(/^([A-Z_]+)/);
            if (courseMatch && enrolledSubjects.includes(courseMatch[1])) {
              studentTimetable[dayIndex][slotIndex] = entry;
            }
          });
        }
      });
    });

    return studentTimetable;
  }

  generateStaffTimetable(masterTimetable, facultyName) {
    const staffTimetable = [];
    
    // Initialize empty timetable grid
    for (let day = 0; day < 5; day++) {
      staffTimetable[day] = [];
      for (let slot = 0; slot < 8; slot++) {
        staffTimetable[day][slot] = null;
      }
    }

    // Fill staff timetable based on faculty assignments
    masterTimetable.forEach((daySchedule, dayIndex) => {
      daySchedule.forEach((slotContent, slotIndex) => {
        if (slotContent && slotContent.length > 0) {
          slotContent.forEach(entry => {
            if (entry.includes(facultyName)) {
              staffTimetable[dayIndex][slotIndex] = entry;
            }
          });
        }
      });
    });

    return staffTimetable;
  }
}

module.exports = TimetableGenerator;