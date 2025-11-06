const { spawn } = require('child_process');
const path = require('path');

class TimetableGenerator {
  constructor() {
    // Python OR-Tools CP solver implementation
    this.pythonScriptPath = path.join(__dirname, '..', 'timetable_solver.py');
  }

  async generateMasterTimetable(subjects, rooms, faculty, constraints, enrollments = []) {
    // Use Python OR-Tools CP solver for optimized timetable generation
    
    try {
      console.log('Generating timetable using Python OR-Tools CP solver...');
      
      // Convert subjects object to array format expected by Python
      const subjectsArray = [];
      if (typeof subjects === 'object' && !Array.isArray(subjects)) {
        // If subjects is an object with keys, convert to array
        Object.values(subjects).forEach(subject => {
          subjectsArray.push({
            id: subject.id,
            course_code: subject.course_code || '',
            course_name: subject.course_name || subject.subject || '',
            semester: subject.semester || '',
            credits: subject.credits || 0,
            course_type: subject.course_type || 'Theory',
            min_lab_hours: subject.min_lab_hours || 0,
            min_theory_hours: subject.min_theory_hours || 0,
            max_capacity: subject.max_capacity || 100,
            instructor_id: subject.instructor_id || null,
            instructor_name: subject.instructor_name || 'TBA'
          });
        });
      } else if (Array.isArray(subjects)) {
        subjectsArray.push(...subjects);
      }
      
      // Convert rooms object to array format
      const roomsArray = [];
      if (typeof rooms === 'object' && !Array.isArray(rooms)) {
        Object.values(rooms).forEach(room => {
          roomsArray.push({
            id: room.id,
            room_id: room.room_id || '',
            building: room.building || '',
            capacity: room.capacity || 100,
            room_type: room.room_type || 'Lecture Hall'
          });
        });
      } else if (Array.isArray(rooms)) {
        roomsArray.push(...rooms);
      }
      
      // Convert faculty object to array format
      const facultyArray = [];
      if (typeof faculty === 'object' && !Array.isArray(faculty)) {
        Object.values(faculty).forEach(f => {
          facultyArray.push({
            id: f.id || f.user_id,
            name: f.name || '',
            department: f.department || '',
            availability: f.availability || {},
            max_hours_per_week: f.max_hours_per_week || 40
          });
        });
      } else if (Array.isArray(faculty)) {
        facultyArray.push(...faculty);
      }
      
      // Prepare input data for Python script
      const inputData = {
        subjects: subjectsArray,
        rooms: roomsArray,
        faculty: facultyArray,
        enrollments: Array.isArray(enrollments) ? enrollments : [],
        days: constraints.days || 5,
        periods_per_day: constraints.periods_per_day || 8,
        lunch_break_period: constraints.lunch_break_period || 4
      };
      
      console.log(`Preparing data for solver: ${subjectsArray.length} subjects, ${roomsArray.length} rooms, ${facultyArray.length} faculty, ${enrollments.length} enrollments`);
      
      // Call Python script
      const result = await this.callPythonSolver(inputData);
      
      if (result.success) {
        console.log(`Timetable generated successfully: ${result.schedule_data?.length || 0} scheduled classes`);
        return result;
      } else {
        console.error('Timetable generation failed:', result.message);
        return result;
      }
      
    } catch (error) {
      console.error('Error calling Python timetable solver:', error);
      return {
        success: false,
        message: `Error generating timetable: ${error.message}`
      };
    }
  }

  async callPythonSolver(inputData) {
    return new Promise((resolve, reject) => {
      // For Windows, use 'python', for Unix/Linux/Mac use 'python3'
      const pythonCommand = process.platform === 'win32' ? 'python' : 'python3';
      const pythonProcess = spawn(pythonCommand, [this.pythonScriptPath], {
        cwd: path.join(__dirname, '..')
      });
      
      let stdout = '';
      let stderr = '';
      
      // Send input data as JSON to stdin
      pythonProcess.stdin.write(JSON.stringify(inputData));
      pythonProcess.stdin.end();
      
      // Collect stdout
      pythonProcess.stdout.on('data', (data) => {
        stdout += data.toString();
      });
      
      // Collect stderr
      pythonProcess.stderr.on('data', (data) => {
        stderr += data.toString();
        console.error('Python stderr:', data.toString());
      });
      
      // Handle process completion
      pythonProcess.on('close', (code) => {
        if (code !== 0) {
          console.error(`Python process exited with code ${code}`);
          console.error('stderr:', stderr);
          return resolve({
            success: false,
            message: `Python solver failed with exit code ${code}. Error: ${stderr || 'Unknown error'}`
          });
        }
        
        try {
          // Parse JSON output from Python
          const result = JSON.parse(stdout);
          resolve(result);
        } catch (parseError) {
          console.error('Failed to parse Python output:', parseError);
          console.error('Python stdout:', stdout);
          resolve({
            success: false,
            message: `Failed to parse solver output: ${parseError.message}. Output: ${stdout}`
          });
        }
      });
      
      // Handle errors
      pythonProcess.on('error', (error) => {
        console.error('Failed to start Python process:', error);
        resolve({
          success: false,
          message: `Failed to start Python solver: ${error.message}. Make sure Python 3 and ortools are installed.`
        });
      });
    });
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