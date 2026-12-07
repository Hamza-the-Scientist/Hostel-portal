import { Announcement } from '../entities/Announcement';
export declare class AdminService {
    private studentRepo;
    private residentRepo;
    private appRepo;
    private bedRepo;
    private hostelRepo;
    private amenityRepo;
    private imageRepo;
    private settingsRepo;
    private roomChangeRepo;
    private complaintRepo;
    private allocRepo;
    private roomRepo;
    private floorRepo;
    private blockRepo;
    private announcementRepo;
    private feeRepo;
    private challanRepo;
    getDashboardStats(): Promise<{
        totalStudents: number;
        totalResidents: number;
        totalApplicants: number;
        availableSeats: number;
        pendingApplications: number;
        pendingPayments: number;
        roomChangeRequests: number;
        openComplaints: number;
    }>;
    getAllocationStatus(): Promise<{
        open: boolean;
        deadline: string | null;
    }>;
    setAllocationStatus(open: boolean): Promise<{
        open: boolean;
        deadline: string | null;
    }>;
    getStudents(query: {
        name?: string;
        cnic?: string;
        rollNumber?: string;
    }): Promise<{
        studentId: number;
        cnic: string;
        rollNumber: string;
        name: string;
        department: string;
        academicYear: string;
        district: string;
        gender: string;
    }[]>;
    getHostels(): Promise<{
        hostelId: number;
        name: string;
        gender: string;
        address: string;
        description: string;
        eligibilityRequirement: string;
        totalRooms: number;
        allotedRooms: number;
        availableRooms: number;
        amenities: string[];
        images: string[];
        isActive: boolean;
    }[]>;
    createHostel(body: {
        name: string;
        gender?: string;
        address?: string;
        description?: string;
        eligibilityRequirement?: string;
        totalRooms?: number;
        amenities?: string[];
        images?: string[];
    }): Promise<{
        hostelId: number;
        name: string;
        gender: string;
        address: string;
        description: string;
        eligibilityRequirement: string;
        totalRooms: number;
        amenities: string[];
        images: string[];
        isActive: boolean;
    }>;
    updateHostel(id: number, body: {
        name: string;
        gender?: string;
        address?: string;
        description?: string;
        eligibilityRequirement?: string;
        totalRooms?: number;
        amenities?: string[];
        images?: string[];
    }): Promise<{
        hostelId: number;
        name: string;
        gender: string;
        address: string;
        description: string;
        eligibilityRequirement: string;
        totalRooms: number;
        amenities: string[];
        images: string[];
        isActive: boolean;
    }>;
    deleteHostel(id: number): Promise<{
        message: string;
    }>;
    private getHostelById;
    getResidents(filter?: {
        isCurrentResident?: string | boolean;
        hostelId?: number;
    }): Promise<{
        residentId: number;
        studentId: number;
        studentName: string;
        cnic: string;
        rollNumber: string;
        department: string;
        hostelId: number;
        hostelName: string;
        block: string;
        room: string;
        bed: string;
        checkInDate: string;
        checkOutDate: string | null;
        isCurrentResident: boolean;
        status: string;
    }[]>;
    assignResidentChallan(residentId: number, amount: number): Promise<{
        message: string;
        challanId: number;
        challanNumber: string;
        amount: number;
        dueDate: string;
    }>;
    getApplications(filter?: {
        status?: string;
        search?: string;
    }): Promise<{
        applicationId: number;
        id: number;
        studentId: number;
        cnic: string;
        name: string;
        rollNo: string;
        rollNumber: string;
        department: string;
        province: string;
        district: string;
        batch: string;
        status: string;
        hostelId: number;
        hostelName: string;
        preferenceOrder: number;
        submittedAt: Date | null;
        createdAt: Date;
    }[]>;
    getRooms(hostelId?: number): Promise<{
        roomId: number;
        hostelId: number;
        hostelName: string;
        block: string;
        floor: number;
        number: string;
        roomNumber: string;
        roomType: string;
        totalBeds: number;
        isUnderMaintenance: boolean;
        isActive: boolean;
    }[]>;
    getAnnouncements(): Promise<Announcement[]>;
    createAnnouncement(adminId: number, body: {
        title: string;
        content: string;
        targetAudience?: string;
    }): Promise<Announcement>;
    deleteAnnouncement(id: number): Promise<{
        message: string;
    }>;
    getSettings(): Promise<{
        processingFee: number;
        hostelFee: number;
        applicationDeadline: string | null;
        allocationOpen: boolean;
        academicYear: string;
    }>;
    updateSettings(dto: {
        allocationOpen?: boolean;
        applicationDeadline?: string;
        processingFee?: number;
        hostelFee?: number;
    }): Promise<{
        processingFee: number;
        hostelFee: number;
        applicationDeadline: string | null;
        allocationOpen: boolean;
        academicYear: string;
    }>;
}
//# sourceMappingURL=admin.service.d.ts.map