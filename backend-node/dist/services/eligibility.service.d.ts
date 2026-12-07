export declare class EligibilityService {
    /**
     * Core eligibility evaluation: checks whether a student passes all active rules for a hostel.
     * - Rules of different types (District vs Campus) are evaluated as AND.
     * - Values within a single rule are OR.
     * - Exclude rules cause immediate failure if matched.
     * - No active rules = no restriction (eligible).
     */
    static checkEligibility(studentId: number, hostelId: number): Promise<boolean>;
    /** Load district names from the Districts table. */
    static getDistricts(): Promise<string[]>;
    /** Return known campus names. */
    static getCampuses(): Promise<string[]>;
}
//# sourceMappingURL=eligibility.service.d.ts.map