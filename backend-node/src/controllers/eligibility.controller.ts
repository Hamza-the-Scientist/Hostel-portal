import { Request, Response, NextFunction } from 'express';
import { IsNull } from 'typeorm';
import { AppDataSource } from '../config/database';
import { ApplicationStatus } from '../domain/application-status';
import { AcademicYear } from '../entities/AcademicYear';
import { Application } from '../entities/Application';
import { AuditLog } from '../entities/AuditLog';
import { CategoryRule } from '../entities/CategoryRule';
import { District } from '../entities/District';
import { DistrictRule, RuleEffect, RuleScope } from '../entities/DistrictRule';
import { EligibilityRule } from '../entities/EligibilityRule';
import { Hostel } from '../entities/Hostel';
import { transition } from '../services/application-transition.service';
import { EligibilityService, evaluateRulesSync } from '../services/eligibility.service';

const PRE_ALLOCATION_STATUSES: ApplicationStatus[] = [
  ApplicationStatus.PendingConfirmation,
  ApplicationStatus.DetailsConfirmed,
  ApplicationStatus.ProcessingFeePending,
  ApplicationStatus.PaymentVerificationPending,
  ApplicationStatus.UnderProcess,
  ApplicationStatus.Waitlisted,
  ApplicationStatus.DocumentRejected,
];

const NOT_YET_VERIFIED_STATUSES = new Set<string>([
  ApplicationStatus.PendingConfirmation,
  ApplicationStatus.DetailsConfirmed,
  ApplicationStatus.ProcessingFeePending,
  ApplicationStatus.PaymentVerificationPending,
]);

export class EligibilityController {
  static async getDistricts(_req: Request, res: Response, next: NextFunction): Promise<void> {
    try {
      res.json(await EligibilityService.getDistricts());
    } catch (error) {
      next(error);
    }
  }

  static async getDistrictObjects(_req: Request, res: Response, next: NextFunction): Promise<void> {
    try {
      res.json(await EligibilityService.getDistrictObjects());
    } catch (error) {
      next(error);
    }
  }

  static async getCampuses(_req: Request, res: Response, next: NextFunction): Promise<void> {
    try {
      res.json(await EligibilityService.getCampuses());
    } catch (error) {
      next(error);
    }
  }

  // ── Legacy Hostel Rules (AcademicYear, Program, MinCpn, Campus) ────────────
  static async getRulesByHostel(req: Request, res: Response, next: NextFunction): Promise<void> {
    try {
      const hostelId = parseInt(req.params.hostelId, 10);
      const ruleRepo = AppDataSource.getRepository(EligibilityRule);
      const rules = await ruleRepo.find({ where: { hostelId }, order: { createdAt: 'ASC' } });
      res.json(rules);
    } catch (error) {
      next(error);
    }
  }

  static async createRule(req: Request, res: Response, next: NextFunction): Promise<void> {
    try {
      const { hostelId, ruleType, mode, values, isActive } = req.body;
      if (!hostelId || !ruleType || !mode) {
        res.status(400).json({ message: 'hostelId, ruleType, and mode are required.' });
        return;
      }
      if (!values || !Array.isArray(values) || values.length === 0) {
        res.status(400).json({ message: 'At least one value is required.' });
        return;
      }
      const ruleRepo = AppDataSource.getRepository(EligibilityRule);
      const saved = await ruleRepo.save(
        ruleRepo.create({ hostelId, ruleType, mode, values, isActive: isActive !== false })
      );
      res.status(201).json(saved);
    } catch (error) {
      next(error);
    }
  }

  static async updateRule(req: Request, res: Response, next: NextFunction): Promise<void> {
    try {
      const id = parseInt(req.params.id, 10);
      const ruleRepo = AppDataSource.getRepository(EligibilityRule);
      const rule = await ruleRepo.findOne({ where: { ruleId: id } });
      if (!rule) {
        res.status(404).json({ message: 'Rule not found' });
        return;
      }
      if (req.body.ruleType !== undefined) rule.ruleType = req.body.ruleType;
      if (req.body.mode !== undefined) rule.mode = req.body.mode;
      if (req.body.values !== undefined) rule.values = req.body.values;
      if (req.body.isActive !== undefined) rule.isActive = req.body.isActive;
      res.json(await ruleRepo.save(rule));
    } catch (error) {
      next(error);
    }
  }

  static async deleteRule(req: Request, res: Response, next: NextFunction): Promise<void> {
    try {
      const id = parseInt(req.params.id, 10);
      const ruleRepo = AppDataSource.getRepository(EligibilityRule);
      const rule = await ruleRepo.findOne({ where: { ruleId: id } });
      if (!rule) {
        res.status(404).json({ message: 'Rule not found' });
        return;
      }
      await ruleRepo.remove(rule);
      res.json({ message: 'Rule deleted successfully' });
    } catch (error) {
      next(error);
    }
  }

  // ── District Rules (Step A & D) ────────────────────────────────────────────
  static async getDistrictRules(req: Request, res: Response, next: NextFunction): Promise<void> {
    try {
      const scope = (req.query.scope as string | undefined)?.trim();
      const hostelId = req.query.hostelId ? parseInt(req.query.hostelId as string, 10) : undefined;

      const [rules, districts] = await Promise.all([
        AppDataSource.getRepository(DistrictRule).find({ order: { ruleId: 'ASC' } }),
        AppDataSource.getRepository(District).find(),
      ]);
      const distNameMap = new Map<number, string>(districts.map((d) => [d.districtId, d.name]));

      let filtered = rules;
      if (scope === 'Global' || scope === 'Hostel') {
        filtered = filtered.filter((r) => r.scope === scope);
      }
      if (hostelId !== undefined && !isNaN(hostelId)) {
        filtered = filtered.filter((r) => r.hostelId === hostelId);
      }

      res.json(
        filtered.map((r) => ({
          ...r,
          districtName: r.districtId === null ? 'All other districts' : distNameMap.get(r.districtId) || `District #${r.districtId}`,
        }))
      );
    } catch (error) {
      next(error);
    }
  }

  static async createDistrictRules(req: Request, res: Response, next: NextFunction): Promise<void> {
    try {
      const scope = req.body.scope as RuleScope;
      const hostelId = scope === 'Hostel' ? Number(req.body.hostelId) : null;
      const effect = req.body.effect as RuleEffect;
      const note = (req.body.note || '').trim() || null;
      const isActive = req.body.isActive !== false;
      const userId = req.user?.userId || null;

      if (scope !== 'Global' && scope !== 'Hostel') {
        res.status(400).json({ message: 'Scope must be Global or Hostel.' });
        return;
      }
      if (scope === 'Hostel' && (!hostelId || isNaN(hostelId))) {
        res.status(400).json({ message: 'hostelId is required for Hostel scope.' });
        return;
      }
      if (effect !== 'Allow' && effect !== 'Block') {
        res.status(400).json({ message: 'Effect must be Allow or Block.' });
        return;
      }

      const rawIds: Array<number | null> = Array.isArray(req.body.districtIds)
        ? req.body.districtIds
        : [req.body.districtId !== undefined ? req.body.districtId : null];

      const targets = Array.from(
        new Set(rawIds.map((v) => (v === null || v === undefined || v === '' as any ? null : Number(v))))
      );
      if (targets.length === 0) {
        res.status(400).json({ message: 'Select at least one district or "All other districts".' });
        return;
      }

      const repo = AppDataSource.getRepository(DistrictRule);
      const auditRepo = AppDataSource.getRepository(AuditLog);
      const created: DistrictRule[] = [];

      for (const distId of targets) {
        const dup = await repo.findOne({
          where: {
            scope,
            hostelId: hostelId === null ? IsNull() : hostelId,
            districtId: distId === null ? IsNull() : distId,
          },
        });
        if (dup) {
          res.status(409).json({
            message: `A ${scope} rule already exists for ${distId === null ? '"All other districts"' : `district #${distId}`}.`,
          });
          return;
        }
      }

      for (const distId of targets) {
        const saved = await repo.save(
          repo.create({
            scope,
            hostelId,
            districtId: distId,
            effect,
            note,
            isActive,
            createdBy: userId,
          })
        );
        created.push(saved);
      }

      await auditRepo.save(
        auditRepo.create({
          tableName: 'district_rules',
          recordId: created.map((c) => c.ruleId).join(','),
          action: 'INSERT',
          newValues: created,
          performedByUserId: userId,
          ipAddress: req.ip,
        })
      );

      res.status(201).json(created);
    } catch (error) {
      next(error);
    }
  }

  static async updateDistrictRule(req: Request, res: Response, next: NextFunction): Promise<void> {
    try {
      const id = parseInt(req.params.id, 10);
      const repo = AppDataSource.getRepository(DistrictRule);
      const auditRepo = AppDataSource.getRepository(AuditLog);
      const rule = await repo.findOne({ where: { ruleId: id } });
      if (!rule) {
        res.status(404).json({ message: 'District rule not found.' });
        return;
      }
      const oldValues = { effect: rule.effect, note: rule.note, isActive: rule.isActive };
      if (req.body.effect === 'Allow' || req.body.effect === 'Block') rule.effect = req.body.effect;
      if (req.body.note !== undefined) rule.note = (req.body.note || '').trim() || null;
      if (req.body.isActive !== undefined) rule.isActive = Boolean(req.body.isActive);

      const saved = await repo.save(rule);
      await auditRepo.save(
        auditRepo.create({
          tableName: 'district_rules',
          recordId: String(id),
          action: 'UPDATE',
          oldValues,
          newValues: { effect: saved.effect, note: saved.note, isActive: saved.isActive },
          performedByUserId: req.user?.userId || null,
          ipAddress: req.ip,
        })
      );
      res.json(saved);
    } catch (error) {
      next(error);
    }
  }

  static async deleteDistrictRule(req: Request, res: Response, next: NextFunction): Promise<void> {
    try {
      const id = parseInt(req.params.id, 10);
      const repo = AppDataSource.getRepository(DistrictRule);
      const auditRepo = AppDataSource.getRepository(AuditLog);
      const rule = await repo.findOne({ where: { ruleId: id } });
      if (!rule) {
        res.status(404).json({ message: 'District rule not found.' });
        return;
      }
      await repo.remove(rule);
      await auditRepo.save(
        auditRepo.create({
          tableName: 'district_rules',
          recordId: String(id),
          action: 'DELETE',
          oldValues: rule,
          performedByUserId: req.user?.userId || null,
          ipAddress: req.ip,
        })
      );
      res.json({ message: 'District rule deleted.' });
    } catch (error) {
      next(error);
    }
  }

  static async getEffectiveDistrictRules(req: Request, res: Response, next: NextFunction): Promise<void> {
    try {
      const hostelId = parseInt(req.params.hostelId, 10);
      const [districts, rules] = await Promise.all([
        AppDataSource.getRepository(District).find({ order: { name: 'ASC' } }),
        AppDataSource.getRepository(DistrictRule).find({ where: { isActive: true } }),
      ]);

      const resolveOne = (districtId: number | null, districtName: string) => {
        const hExact = districtId !== null ? rules.find((r) => r.scope === 'Hostel' && r.hostelId === hostelId && r.districtId === districtId) : undefined;
        if (hExact) return { districtId, districtName, effect: hExact.effect, source: 'Hostel', note: hExact.note };
        const hWild = rules.find((r) => r.scope === 'Hostel' && r.hostelId === hostelId && r.districtId === null);
        if (hWild) return { districtId, districtName, effect: hWild.effect, source: 'Hostel', note: hWild.note };
        const gExact = districtId !== null ? rules.find((r) => r.scope === 'Global' && r.districtId === districtId) : undefined;
        if (gExact) return { districtId, districtName, effect: gExact.effect, source: 'Global', note: gExact.note };
        const gWild = rules.find((r) => r.scope === 'Global' && r.districtId === null);
        if (gWild) return { districtId, districtName, effect: gWild.effect, source: 'Global', note: gWild.note };
        return { districtId, districtName, effect: 'Allow', source: 'Default', note: null };
      };

      const rows = districts.map((d) => resolveOne(d.districtId, d.name));
      rows.push(resolveOne(null, 'All other / unmapped districts'));
      res.json(rows);
    } catch (error) {
      next(error);
    }
  }

  // ── Category Rules (Step A & D) ────────────────────────────────────────────
  static async getCategoryRules(req: Request, res: Response, next: NextFunction): Promise<void> {
    try {
      const scope = (req.query.scope as string | undefined)?.trim();
      const hostelId = req.query.hostelId ? parseInt(req.query.hostelId as string, 10) : undefined;
      let rules = await AppDataSource.getRepository(CategoryRule).find({ order: { ruleId: 'ASC' } });
      if (scope === 'Global' || scope === 'Hostel') rules = rules.filter((r) => r.scope === scope);
      if (hostelId !== undefined && !isNaN(hostelId)) rules = rules.filter((r) => r.hostelId === hostelId);
      res.json(rules);
    } catch (error) {
      next(error);
    }
  }

  static async upsertCategoryRule(req: Request, res: Response, next: NextFunction): Promise<void> {
    try {
      const scope = req.body.scope as RuleScope;
      const hostelId = scope === 'Hostel' ? Number(req.body.hostelId) : null;
      const admissionCategory = req.body.admissionCategory as 'Merit' | 'SelfFinance' | 'Evening';
      const effect = req.body.effect as RuleEffect;
      const isActive = req.body.isActive !== false;
      const note = (req.body.note || '').trim() || null;

      if (!['Merit', 'SelfFinance', 'Evening'].includes(admissionCategory)) {
        res.status(400).json({ message: 'Invalid admissionCategory.' });
        return;
      }
      if (effect !== 'Allow' && effect !== 'Block') {
        res.status(400).json({ message: 'Effect must be Allow or Block.' });
        return;
      }
      if (scope === 'Hostel' && (!hostelId || isNaN(hostelId))) {
        res.status(400).json({ message: 'hostelId is required for Hostel scope.' });
        return;
      }

      const repo = AppDataSource.getRepository(CategoryRule);
      const auditRepo = AppDataSource.getRepository(AuditLog);
      let rule = await repo.findOne({
        where: {
          scope,
          hostelId: hostelId === null ? IsNull() : hostelId,
          admissionCategory,
        },
      });
      const oldValues = rule ? { effect: rule.effect, isActive: rule.isActive } : null;
      if (!rule) {
        rule = repo.create({ scope, hostelId, admissionCategory, effect, isActive, note });
      } else {
        rule.effect = effect;
        rule.isActive = isActive;
        rule.note = note;
      }
      const saved = await repo.save(rule);

      await auditRepo.save(
        auditRepo.create({
          tableName: 'category_rules',
          recordId: String(saved.ruleId),
          action: oldValues ? 'UPDATE' : 'INSERT',
          oldValues,
          newValues: { scope, hostelId, admissionCategory, effect, isActive },
          performedByUserId: req.user?.userId || null,
          ipAddress: req.ip,
        })
      );

      res.json(saved);
    } catch (error) {
      next(error);
    }
  }

  // ── Impact Preview, Check-a-Student & Run Eligibility Check ────────────────
  static async impactPreview(req: Request, res: Response, next: NextFunction): Promise<void> {
    try {
      const { type, action, rule } = req.body || {};
      const activeYear = await AppDataSource.getRepository(AcademicYear).findOne({ where: { isActive: true } });
      const academicYear = activeYear?.label || '2025-2026';

      const [apps, hostels, curDistRules, curCatRules, allLegacy] = await Promise.all([
        AppDataSource.getRepository(Application).find({
          where: PRE_ALLOCATION_STATUSES.map((st) => ({ academicYear, status: st })),
          relations: ['preferences'],
        }),
        AppDataSource.getRepository(Hostel).find({ where: { isActive: true, isDeleted: false } }),
        AppDataSource.getRepository(DistrictRule).find(),
        AppDataSource.getRepository(CategoryRule).find(),
        AppDataSource.getRepository(EligibilityRule).find({ where: { isActive: true } }),
      ]);

      const simDist = curDistRules.map((r) => ({ ...r }));
      const simCat = curCatRules.map((r) => ({ ...r }));

      if (type === 'district' && rule) {
        if (action === 'delete' && rule.ruleId) {
          const idx = simDist.findIndex((r) => r.ruleId === rule.ruleId);
          if (idx >= 0) simDist.splice(idx, 1);
        } else if (action === 'save') {
          const ids: Array<number | null> = Array.isArray(rule.districtIds)
            ? rule.districtIds
            : [rule.districtId ?? null];
          for (const distId of ids) {
            const idx = simDist.findIndex(
              (r) => r.scope === rule.scope && r.hostelId === (rule.hostelId ?? null) && r.districtId === distId
            );
            const entry = {
              ruleId: rule.ruleId || 0,
              scope: rule.scope,
              hostelId: rule.scope === 'Hostel' ? Number(rule.hostelId) : null,
              districtId: distId,
              effect: rule.effect,
              note: rule.note || null,
              isActive: rule.isActive !== false,
              createdBy: null,
              createdAt: new Date(),
              updatedAt: new Date(),
            };
            if (idx >= 0) simDist[idx] = entry;
            else simDist.push(entry);
          }
        }
      } else if (type === 'category' && rule) {
        const idx = simCat.findIndex(
          (r) =>
            r.scope === rule.scope &&
            r.hostelId === (rule.hostelId ?? null) &&
            r.admissionCategory === rule.admissionCategory
        );
        const entry = {
          ruleId: rule.ruleId || 0,
          scope: rule.scope,
          hostelId: rule.scope === 'Hostel' ? Number(rule.hostelId) : null,
          admissionCategory: rule.admissionCategory,
          effect: rule.effect,
          note: rule.note || null,
          isActive: rule.isActive !== false,
          createdAt: new Date(),
          updatedAt: new Date(),
        };
        if (idx >= 0) simCat[idx] = entry;
        else simCat.push(entry);
      }

      const hostelMap = new Map(hostels.map((h) => [h.hostelId, h]));
      let totalAffected = 0;
      let notYetVerified = 0;
      let underProcess = 0;

      for (const app of apps) {
        const studentInput = await EligibilityService.buildEvalStudentInput(app.studentId);
        if (!studentInput) continue;

        let wasOk = true;
        let nowOk = true;
        for (const p of app.preferences || []) {
          const h = hostelMap.get(p.hostelId);
          if (!h) continue;
          const hLeg = allLegacy.filter((l) => l.hostelId === h.hostelId);
          const before = evaluateRulesSync({
            student: studentInput,
            hostel: { hostelId: h.hostelId, name: h.name, gender: h.gender },
            districtRules: curDistRules,
            categoryRules: curCatRules,
            legacyRules: hLeg,
          });
          const after = evaluateRulesSync({
            student: studentInput,
            hostel: { hostelId: h.hostelId, name: h.name, gender: h.gender },
            districtRules: simDist,
            categoryRules: simCat,
            legacyRules: hLeg,
          });
          if (!before.eligible) wasOk = false;
          if (!after.eligible) nowOk = false;
        }

        if (wasOk !== nowOk || !nowOk) {
          if (wasOk && !nowOk) {
            totalAffected++;
            if (NOT_YET_VERIFIED_STATUSES.has(app.status)) notYetVerified++;
            else underProcess++;
          }
        }
      }

      res.json({ totalAffected, notYetVerified, underProcess });
    } catch (error) {
      next(error);
    }
  }

  static async checkStudent(req: Request, res: Response, next: NextFunction): Promise<void> {
    try {
      const studentId = parseInt(req.params.studentId, 10);
      if (isNaN(studentId)) {
        res.status(400).json({ message: 'Invalid studentId' });
        return;
      }
      res.json(await EligibilityService.evaluateAllHostels(studentId));
    } catch (error) {
      next(error);
    }
  }

  static async runEligibilityCheck(req: Request, res: Response, next: NextFunction): Promise<void> {
    try {
      const activeYear = await AppDataSource.getRepository(AcademicYear).findOne({ where: { isActive: true } });
      const academicYear = activeYear?.label || '2025-2026';
      const userId = req.user?.userId || 1;
      const actorName = req.user?.email || 'Admin';

      const apps = await AppDataSource.getRepository(Application).find({
        where: PRE_ALLOCATION_STATUSES.map((st) => ({ academicYear, status: st })),
        relations: ['preferences'],
      });

      let movedToIneligible = 0;
      let stillEligible = 0;

      for (const app of apps) {
        const reasons: string[] = [];
        for (const p of app.preferences || []) {
          const evalRes = await EligibilityService.evaluate(app.studentId, p.hostelId);
          if (!evalRes.eligible) reasons.push(...evalRes.reasons);
        }

        if (reasons.length > 0) {
          const uniqueReason = Array.from(new Set(reasons))[0];
          await transition(
            app.applicationId,
            ApplicationStatus.Ineligible,
            { userId, role: 'Admin', name: actorName, ipAddress: req.ip },
            uniqueReason
          );
          movedToIneligible++;
        } else {
          stillEligible++;
        }
      }

      const auditRepo = AppDataSource.getRepository(AuditLog);
      await auditRepo.save(
        auditRepo.create({
          tableName: 'Applications',
          recordId: academicYear,
          action: 'UPDATE',
          newValues: { action: 'RUN_ELIGIBILITY_CHECK', checked: apps.length, movedToIneligible, stillEligible },
          performedByUserId: userId,
          ipAddress: req.ip,
        })
      );

      res.json({
        academicYear,
        checked: apps.length,
        movedToIneligible,
        stillEligible,
      });
    } catch (error) {
      next(error);
    }
  }
}
