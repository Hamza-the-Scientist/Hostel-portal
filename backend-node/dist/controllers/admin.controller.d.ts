import { Request, Response, NextFunction } from 'express';
export declare class AdminController {
    static getDashboardStats(req: Request, res: Response, next: NextFunction): Promise<void>;
    static getAllocationStatus(req: Request, res: Response, next: NextFunction): Promise<void>;
    static setAllocationStatus(req: Request, res: Response, next: NextFunction): Promise<void>;
    static getStudents(req: Request, res: Response, next: NextFunction): Promise<void>;
    static getHostels(req: Request, res: Response, next: NextFunction): Promise<void>;
    static createHostel(req: Request, res: Response, next: NextFunction): Promise<void>;
    static updateHostel(req: Request, res: Response, next: NextFunction): Promise<void>;
    static deleteHostel(req: Request, res: Response, next: NextFunction): Promise<void>;
    static getResidents(req: Request, res: Response, next: NextFunction): Promise<void>;
    static assignResidentChallan(req: Request, res: Response, next: NextFunction): Promise<void>;
    static getApplications(req: Request, res: Response, next: NextFunction): Promise<void>;
    static getRooms(req: Request, res: Response, next: NextFunction): Promise<void>;
    static getAnnouncements(req: Request, res: Response, next: NextFunction): Promise<void>;
    static createAnnouncement(req: Request, res: Response, next: NextFunction): Promise<void>;
    static deleteAnnouncement(req: Request, res: Response, next: NextFunction): Promise<void>;
    static getSettings(req: Request, res: Response, next: NextFunction): Promise<void>;
    static updateSettings(req: Request, res: Response, next: NextFunction): Promise<void>;
}
//# sourceMappingURL=admin.controller.d.ts.map