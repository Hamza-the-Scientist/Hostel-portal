"use strict";
Object.defineProperty(exports, "__esModule", { value: true });
exports.StudentController = void 0;
const student_service_1 = require("../services/student.service");
const studentService = new student_service_1.StudentService();
class StudentController {
    static async getProfile(req, res, next) {
        try {
            const userId = req.user?.userId;
            if (!userId) {
                res.status(401).json({ message: 'Unauthorized' });
                return;
            }
            const profile = await studentService.getProfile(userId);
            res.json(profile);
        }
        catch (error) {
            next(error);
        }
    }
    static async updateProfile(req, res, next) {
        try {
            const userId = req.user?.userId;
            if (!userId) {
                res.status(401).json({ message: 'Unauthorized' });
                return;
            }
            const updatedProfile = await studentService.updateProfile(userId, req.body);
            res.json(updatedProfile);
        }
        catch (error) {
            next(error);
        }
    }
    // New endpoint: Get active residency information for the logged-in student
    static async getResidency(req, res, next) {
        try {
            const userId = req.user?.userId;
            if (!userId) {
                res.status(401).json({ message: 'Unauthorized' });
                return;
            }
            const residency = await studentService.getResidency(userId);
            res.json(residency);
        }
        catch (error) {
            next(error);
        }
    }
    // New endpoint: Get the latest application details for the logged-in student
    static async getApplication(req, res, next) {
        try {
            const userId = req.user?.userId;
            if (!userId) {
                res.status(401).json({ message: 'Unauthorized' });
                return;
            }
            const application = await studentService.getApplication(userId);
            res.json(application);
        }
        catch (error) {
            next(error);
        }
    }
    // New endpoint: Get merit result (e.g., CGPA and semester) for the logged-in student
    static async getMeritResult(req, res, next) {
        try {
            const userId = req.user?.userId;
            if (!userId) {
                res.status(401).json({ message: 'Unauthorized' });
                return;
            }
            const merit = await studentService.getMeritResult(userId);
            res.json(merit);
        }
        catch (error) {
            next(error);
        }
    }
}
exports.StudentController = StudentController;
//# sourceMappingURL=student.controller.js.map