import { Component, OnInit, computed, inject, signal } from '@angular/core';
import { CommonModule } from '@angular/common';
import { FormsModule } from '@angular/forms';
import { MatIconModule } from '@angular/material/icon';
import { MatSnackBar, MatSnackBarModule } from '@angular/material/snack-bar';
import { forkJoin } from 'rxjs';
import { finalize } from 'rxjs/operators';
import {
  CategoryRuleDto,
  DistrictRuleDto,
  EffectiveRuleRowDto,
  EligibilityService,
} from '../../core/admin/eligibility.service';
import { ModalShellComponent } from '../../shared/modal-shell/modal-shell.component';

export interface UnifiedRuleRow {
  kind: 'district' | 'category';
  ruleTypeLabel: 'District' | 'Admission Category';
  ruleId: number;
  scope: 'Global' | 'Hostel';
  hostelId: number | null;
  appliesTo: string;
  effect: 'Allow' | 'Block';
  note: string | null;
  isActive: boolean;
  rawDistrict?: DistrictRuleDto;
  rawCategory?: CategoryRuleDto;
}

@Component({
  selector: 'app-eligibility',
  standalone: true,
  imports: [CommonModule, FormsModule, MatIconModule, MatSnackBarModule, ModalShellComponent],
  template: `
    <div class="elig-page">
      <div class="page-header">
        <div>
          <h2 class="page-title">Eligibility Rules &amp; Policy Engine</h2>
          <p class="page-subtitle">Configure global and hostel-specific district and admission category rules.</p>
        </div>
        <button type="button" class="btn-primary" [disabled]="acting()" (click)="confirmRunCheck.set(true)">
          {{ acting() ? 'Running...' : 'Run Eligibility Check' }}
        </button>
      </div>

      <div class="quota-note-banner">
        <strong>Note:</strong> District quotas are calculated automatically in <em>Seat Distribution</em>. Manual quota editing is disabled.
      </div>

      <div *ngIf="runSummary() as rs" class="summary-banner">
        <strong>Eligibility Check Complete ({{ rs.academicYear }}):</strong>
        Checked {{ rs.checked }} application(s) &bull; {{ rs.stillEligible }} eligible &bull; {{ rs.movedToIneligible }} moved to Not Eligible.
      </div>

      <!-- SECTION 1: GLOBAL RULES (District + Admission Category combined) -->
      <div class="section-card">
        <div class="section-head">
          <div>
            <h3>Global Rules</h3>
            <p class="muted">Applies to all hostels unless overridden by a hostel-specific rule.</p>
          </div>
          <button type="button" class="btn-primary" (click)="openAddRuleDialog('Global')">+ Add Rule</button>
        </div>

        <div class="empty-note" *ngIf="globalUnifiedRules().length === 0">
          No global rules configured. By default, all districts and admission categories are allowed.
        </div>

        <div class="table-scroll" *ngIf="globalUnifiedRules().length > 0">
          <table class="data-table">
            <thead>
              <tr>
                <th>Rule Type</th>
                <th>Applies To</th>
                <th>Effect</th>
                <th>Note</th>
                <th>Active</th>
                <th>Actions</th>
              </tr>
            </thead>
            <tbody>
              <tr *ngFor="let r of globalUnifiedRules()">
                <td><span class="type-pill">{{ r.ruleTypeLabel }}</span></td>
                <td><strong>{{ r.appliesTo }}</strong></td>
                <td>
                  <span class="effect-badge" [class.allow]="r.effect === 'Allow'" [class.block]="r.effect === 'Block'">{{ r.effect }}</span>
                </td>
                <td>{{ r.note || '—' }}</td>
                <td>
                  <input type="checkbox" [checked]="r.isActive" (change)="toggleUnifiedRule(r)" />
                </td>
                <td class="actions-td">
                  <button type="button" class="btn-sm" (click)="openEditRuleDialog(r)">Edit</button>
                  <button type="button" class="btn-sm danger" (click)="previewDeleteRule(r)">Delete</button>
                </td>
              </tr>
            </tbody>
          </table>
        </div>
      </div>

      <!-- SECTION 2: HOSTEL-SPECIFIC RULES + EFFECTIVE RULES -->
      <div class="section-card">
        <div class="section-head">
          <div>
            <h3>Hostel-specific Rules</h3>
            <p class="muted">Overrides global district and admission category rules for the selected hostel.</p>
          </div>
          <div class="head-controls">
            <select [ngModel]="selectedHostelId()" (ngModelChange)="onHostelChange($event)">
              <option *ngFor="let h of hostels()" [ngValue]="h.hostelId">{{ h.name }} ({{ h.gender }})</option>
            </select>
            <button type="button" class="btn-primary" [disabled]="!selectedHostelId()" (click)="openAddRuleDialog('Hostel')">
              + Add Rule
            </button>
          </div>
        </div>

        <div class="empty-note" *ngIf="hostelUnifiedRules().length === 0">
          No hostel-specific rules for this hostel.
        </div>

        <div class="table-scroll" *ngIf="hostelUnifiedRules().length > 0">
          <table class="data-table">
            <thead>
              <tr>
                <th>Rule Type</th>
                <th>Applies To</th>
                <th>Effect</th>
                <th>Note</th>
                <th>Active</th>
                <th>Actions</th>
              </tr>
            </thead>
            <tbody>
              <tr *ngFor="let r of hostelUnifiedRules()">
                <td><span class="type-pill">{{ r.ruleTypeLabel }}</span></td>
                <td><strong>{{ r.appliesTo }}</strong></td>
                <td>
                  <span class="effect-badge" [class.allow]="r.effect === 'Allow'" [class.block]="r.effect === 'Block'">{{ r.effect }}</span>
                </td>
                <td>{{ r.note || '—' }}</td>
                <td>
                  <input type="checkbox" [checked]="r.isActive" (change)="toggleUnifiedRule(r)" />
                </td>
                <td class="actions-td">
                  <button type="button" class="btn-sm" (click)="openEditRuleDialog(r)">Edit</button>
                  <button type="button" class="btn-sm danger" (click)="previewDeleteRule(r)">Delete</button>
                </td>
              </tr>
            </tbody>
          </table>
        </div>

        <div class="sub-section" *ngIf="effectiveCategoryRules().length > 0 || effectiveDistrictRules().length > 0">
          <h4>Effective rules for this hostel (Read-Only)</h4>
          <div class="effective-subhead">Admission Categories</div>
          <div class="effective-grid" style="margin-bottom: 0.9rem;">
            <div *ngFor="let ef of effectiveCategoryRules()" class="eff-chip" [class.eff-block]="ef.effect === 'Block'">
              <span class="eff-dist">{{ ef.label }}</span>
              <span class="eff-val">{{ ef.effect === 'Allow' ? 'Allowed' : 'Blocked' }} ({{ ef.source }})</span>
            </div>
          </div>
          <div class="effective-subhead">Districts</div>
          <div class="effective-grid">
            <div *ngFor="let ef of effectiveDistrictRules()" class="eff-chip" [class.eff-block]="ef.effect === 'Block'">
              <span class="eff-dist">{{ ef.label }}</span>
              <span class="eff-val">{{ ef.effect === 'Allow' ? 'Allowed' : 'Blocked' }} ({{ ef.source }})</span>
            </div>
          </div>
        </div>
      </div>

      <!-- SINGLE ADD / EDIT RULE MODAL -->
      <app-modal-shell
        *ngIf="ruleModal() as rm"
        [title]="(rm.editing ? 'Edit ' : 'Add ') + rm.scope + ' Rule'"
        size="confirm"
        (closed)="ruleModal.set(null)"
      >
        <div class="form-field" *ngIf="!rm.editing">
          <label>Rule Type</label>
          <select [(ngModel)]="ruleForm.kind" (ngModelChange)="impactInfo.set(null)">
            <option value="district">District</option>
            <option value="category">Admission Category</option>
          </select>
        </div>

        <ng-container *ngIf="ruleForm.kind === 'district'">
          <div class="form-field" *ngIf="!rm.editing">
            <label class="checkbox-inline">
              <input type="checkbox" [(ngModel)]="ruleForm.allOther" />
              Apply to "All other districts" (wildcard)
            </label>
          </div>

          <div class="form-field" *ngIf="!rm.editing && !ruleForm.allOther">
            <label>Select Districts (Ctrl/Shift for multiple)</label>
            <select multiple size="7" [(ngModel)]="ruleForm.districtIds" class="multi-select">
              <option *ngFor="let d of districts()" [ngValue]="d.districtId">{{ d.name }}</option>
            </select>
          </div>

          <div class="form-field" *ngIf="rm.editing">
            <label>District</label>
            <input type="text" [value]="rm.editing.appliesTo" disabled />
          </div>
        </ng-container>

        <ng-container *ngIf="ruleForm.kind === 'category'">
          <div class="form-field">
            <label>Admission Category</label>
            <select [(ngModel)]="ruleForm.admissionCategory" [disabled]="!!rm.editing">
              <option value="Merit">Merit</option>
              <option value="SelfFinance">Self Finance</option>
              <option value="Evening">Evening</option>
            </select>
          </div>
        </ng-container>

        <div class="form-field">
          <label>Effect</label>
          <select [(ngModel)]="ruleForm.effect">
            <option value="Block">Block</option>
            <option value="Allow">Allow</option>
          </select>
        </div>

        <div class="form-field">
          <label>Note (optional)</label>
          <input type="text" [(ngModel)]="ruleForm.note" placeholder="e.g. Policy reason or reference" />
        </div>

        <div *ngIf="impactInfo() as imp" class="impact-box">
          <strong>Impact Preview:</strong> This will affect <strong>{{ imp.totalAffected }}</strong> application(s):
          {{ imp.notYetVerified }} not yet verified, {{ imp.underProcess }} under process.
        </div>

        <div modal-footer class="modal-actions">
          <button type="button" class="btn-outline" (click)="ruleModal.set(null)">Cancel</button>
          <button type="button" class="btn-outline" (click)="previewRuleSave()">Preview Impact</button>
          <button type="button" class="btn-primary" [disabled]="acting()" (click)="saveRule()">
            {{ acting() ? 'Saving...' : 'Save Rule' }}
          </button>
        </div>
      </app-modal-shell>

      <!-- DELETE IMPACT CONFIRMATION MODAL -->
      <app-modal-shell
        *ngIf="pendingDelete() as pd"
        title="Confirm Delete Rule"
        size="confirm"
        (closed)="pendingDelete.set(null)"
      >
        <p style="margin:0;">Delete {{ pd.scope }} {{ pd.ruleTypeLabel }} rule for <strong>{{ pd.appliesTo }}</strong> ({{ pd.effect }})?</p>
        <div *ngIf="impactInfo() as imp" class="impact-box">
          <strong>Impact Preview:</strong> This will affect <strong>{{ imp.totalAffected }}</strong> application(s):
          {{ imp.notYetVerified }} not yet verified, {{ imp.underProcess }} under process.
        </div>
        <div modal-footer class="modal-actions">
          <button type="button" class="btn-outline" (click)="pendingDelete.set(null)">Cancel</button>
          <button type="button" class="btn-sm danger" style="padding:0.5rem 1rem;" [disabled]="acting()" (click)="confirmDeleteRule()">
            {{ acting() ? 'Deleting...' : 'Confirm Delete' }}
          </button>
        </div>
      </app-modal-shell>

      <!-- RUN ELIGIBILITY CHECK CONFIRMATION MODAL -->
      <app-modal-shell
        *ngIf="confirmRunCheck()"
        title="Run Eligibility Check"
        size="confirm"
        (closed)="confirmRunCheck.set(false)"
      >
        <p style="margin:0;">This will re-evaluate all active pre-allocation applications against current rules and move failing ones to <strong>Not Eligible</strong> with a student notification.</p>
        <div modal-footer class="modal-actions">
          <button type="button" class="btn-outline" (click)="confirmRunCheck.set(false)">Cancel</button>
          <button type="button" class="btn-primary" [disabled]="acting()" (click)="executeRunCheck()">
            {{ acting() ? 'Running...' : 'Confirm & Run' }}
          </button>
        </div>
      </app-modal-shell>
    </div>
  `,
  styles: [`
    .elig-page { font-family: 'Inter', 'Segoe UI', sans-serif; display: flex; flex-direction: column; gap: 1.25rem; }
    .page-header { display: flex; justify-content: space-between; align-items: flex-start; gap: 1rem; flex-wrap: wrap; }
    .page-title { margin: 0; color: #013828; font-size: 1.5rem; font-weight: 800; }
    .page-subtitle { margin: 0.25rem 0 0; color: #64748b; font-size: 0.88rem; }
    .quota-note-banner { background: #fefce8; border: 1px solid #fde047; color: #713f12; border-radius: 10px; padding: 0.75rem 1rem; font-size: 0.88rem; }
    .summary-banner { background: #dcfce7; border: 1px solid #86efac; color: #166534; border-radius: 10px; padding: 0.75rem 1rem; font-size: 0.9rem; }
    .section-card { background: #fff; border: 1px solid #e2e8f0; border-radius: 14px; padding: 1.25rem; box-shadow: 0 2px 6px rgba(0,0,0,0.04); }
    .section-head { display: flex; justify-content: space-between; align-items: flex-start; gap: 1rem; flex-wrap: wrap; margin-bottom: 1rem; }
    .section-head h3 { margin: 0; color: #013828; font-size: 1.1rem; font-weight: 800; }
    .muted { margin: 0.2rem 0 0; color: #64748b; font-size: 0.84rem; }
    .head-controls { display: flex; gap: 0.6rem; flex-wrap: wrap; align-items: center; }
    .head-controls select { padding: 0.45rem 0.75rem; border: 1px solid #cbd5e1; border-radius: 8px; }
    .btn-primary { background: #015C3A; color: #fff; border: none; border-radius: 8px; padding: 0.5rem 1rem; font-weight: 700; cursor: pointer; }
    .btn-outline { background: #fff; color: #015C3A; border: 1.5px solid #015C3A; border-radius: 8px; padding: 0.45rem 0.9rem; font-weight: 700; cursor: pointer; }
    .btn-sm { border: 1px solid #cbd5e1; background: #fff; border-radius: 6px; padding: 0.28rem 0.65rem; font-size: 0.76rem; font-weight: 700; cursor: pointer; }
    .btn-sm.danger { background: #c53030; color: #fff; border-color: #c53030; }
    button:disabled { opacity: 0.55; cursor: not-allowed; }
    .empty-note { padding: 1rem; background: #f8fafc; border: 1px dashed #cbd5e1; border-radius: 8px; color: #64748b; font-size: 0.86rem; }
    .table-scroll { overflow-x: auto; }
    .data-table { width: 100%; border-collapse: collapse; font-size: 0.86rem; }
    .data-table th { background: #015C3A; color: #fff; text-align: left; padding: 0.55rem 0.75rem; font-weight: 700; }
    .data-table td { padding: 0.55rem 0.75rem; border-bottom: 1px solid #e2e8f0; }
    .actions-td { display: flex; gap: 0.4rem; flex-wrap: wrap; }
    .type-pill { background: #eef2ff; color: #3730a3; padding: 0.18rem 0.55rem; border-radius: 999px; font-size: 0.74rem; font-weight: 700; white-space: nowrap; }
    .effect-badge { padding: 0.18rem 0.6rem; border-radius: 999px; font-size: 0.75rem; font-weight: 700; }
    .effect-badge.allow { background: #dcfce7; color: #166534; }
    .effect-badge.block { background: #fee2e2; color: #991b1b; }
    .sub-section { margin-top: 1.15rem; }
    .sub-section h4 { margin: 0 0 0.6rem; color: #013828; font-size: 0.92rem; }
    .effective-subhead { font-size: 0.78rem; font-weight: 700; color: #475569; text-transform: uppercase; letter-spacing: 0.04em; margin-bottom: 0.4rem; }
    .effective-grid { display: grid; grid-template-columns: repeat(auto-fill, minmax(220px, 1fr)); gap: 0.5rem; }
    .eff-chip { background: #f4fbf7; border: 1px solid #b7d8c4; border-radius: 8px; padding: 0.45rem 0.65rem; display: flex; flex-direction: column; font-size: 0.78rem; }
    .eff-chip.eff-block { background: #fef2f2; border-color: #fecaca; color: #991b1b; }
    .eff-dist { font-weight: 700; }
    .eff-val { font-size: 0.73rem; }
    .modal-backdrop { position: fixed; inset: 0; background: rgba(0,0,0,0.45); display: flex; align-items: center; justify-content: center; z-index: 1100; padding: 16px; }
    .modal-card { background: #fff; border-radius: 16px; padding: 24px; max-width: 520px; width: 100%; max-height: 90vh; overflow-y: auto; box-shadow: 0 12px 32px rgba(0,0,0,0.22); display: flex; flex-direction: column; gap: 1rem; }
    .modal-card h3 { margin: 0; color: #013828; }
    .form-field { display: flex; flex-direction: column; gap: 0.35rem; font-size: 0.86rem; }
    .form-field select, .form-field input[type=text] { padding: 0.5rem 0.7rem; border: 1px solid #cbd5e1; border-radius: 8px; }
    .checkbox-inline { display: flex; align-items: center; gap: 0.5rem; flex-direction: row; font-weight: 600; }
    .multi-select { min-height: 140px; }
    .impact-box { background: #fefce8; border: 1px solid #fde047; color: #713f12; border-radius: 8px; padding: 0.65rem 0.85rem; font-size: 0.84rem; }
    .modal-actions { display: flex; justify-content: flex-end; gap: 0.55rem; margin-top: 0.25rem; }
  `],
})
export class EligibilityComponent implements OnInit {
  private elig = inject(EligibilityService);
  private snack = inject(MatSnackBar);

  readonly hostels = signal<any[]>([]);
  readonly districts = signal<Array<{ districtId: number; name: string; province: string }>>([]);
  readonly selectedHostelId = signal<number | null>(null);

  readonly globalDistrictRules = signal<DistrictRuleDto[]>([]);
  readonly hostelDistrictRules = signal<DistrictRuleDto[]>([]);
  readonly globalCategoryRules = signal<CategoryRuleDto[]>([]);
  readonly hostelCategoryRules = signal<CategoryRuleDto[]>([]);

  readonly effectiveDistrictRules = signal<EffectiveRuleRowDto[]>([]);
  readonly effectiveCategoryRules = signal<EffectiveRuleRowDto[]>([]);

  readonly globalUnifiedRules = computed<UnifiedRuleRow[]>(() =>
    this.mergeRules(this.globalDistrictRules(), this.globalCategoryRules())
  );
  readonly hostelUnifiedRules = computed<UnifiedRuleRow[]>(() =>
    this.mergeRules(this.hostelDistrictRules(), this.hostelCategoryRules())
  );

  readonly acting = signal(false);
  readonly confirmRunCheck = signal(false);
  readonly runSummary = signal<any>(null);

  readonly ruleModal = signal<{ scope: 'Global' | 'Hostel'; editing?: UnifiedRuleRow } | null>(null);
  readonly pendingDelete = signal<UnifiedRuleRow | null>(null);
  readonly impactInfo = signal<{ totalAffected: number; notYetVerified: number; underProcess: number } | null>(null);

  ruleForm: {
    kind: 'district' | 'category';
    allOther: boolean;
    districtIds: number[];
    admissionCategory: 'Merit' | 'SelfFinance' | 'Evening';
    effect: 'Allow' | 'Block';
    note: string;
  } = {
    kind: 'district',
    allOther: false,
    districtIds: [],
    admissionCategory: 'SelfFinance',
    effect: 'Block',
    note: '',
  };

  ngOnInit() {
    this.elig.getDistrictObjects().subscribe({ next: (d) => this.districts.set(d) });
    this.elig.getHostels().subscribe({
      next: (h) => {
        this.hostels.set(h || []);
        if (h && h.length > 0 && !this.selectedHostelId()) {
          this.onHostelChange(h[0].hostelId);
        }
      },
    });
    this.loadGlobalRules();
  }

  private mergeRules(dist: DistrictRuleDto[], cat: CategoryRuleDto[]): UnifiedRuleRow[] {
    const distRows: UnifiedRuleRow[] = (dist || []).map((d) => ({
      kind: 'district',
      ruleTypeLabel: 'District',
      ruleId: d.ruleId!,
      scope: d.scope,
      hostelId: d.hostelId,
      appliesTo: d.districtName || (d.districtId === null ? 'All other districts' : `District #${d.districtId}`),
      effect: d.effect,
      note: d.note || null,
      isActive: d.isActive,
      rawDistrict: d,
    }));

    const catRows: UnifiedRuleRow[] = (cat || []).map((c) => ({
      kind: 'category',
      ruleTypeLabel: 'Admission Category',
      ruleId: c.ruleId!,
      scope: c.scope,
      hostelId: c.hostelId,
      appliesTo: c.admissionCategory === 'SelfFinance' ? 'Self Finance' : c.admissionCategory,
      effect: c.effect,
      note: c.note || null,
      isActive: c.isActive,
      rawCategory: c,
    }));

    return [...distRows, ...catRows];
  }

  loadGlobalRules() {
    forkJoin({
      dist: this.elig.getDistrictRules('Global'),
      cat: this.elig.getCategoryRules('Global'),
    }).subscribe({
      next: ({ dist, cat }) => {
        this.globalDistrictRules.set(dist);
        this.globalCategoryRules.set(cat);
      },
    });
  }

  onHostelChange(hostelId: number) {
    this.selectedHostelId.set(hostelId);
    if (!hostelId) return;
    forkJoin({
      dist: this.elig.getDistrictRules('Hostel', hostelId),
      cat: this.elig.getCategoryRules('Hostel', hostelId),
      eff: this.elig.getEffectiveRules(hostelId),
    }).subscribe({
      next: ({ dist, cat, eff }) => {
        this.hostelDistrictRules.set(dist);
        this.hostelCategoryRules.set(cat);
        this.effectiveDistrictRules.set(eff?.districts || []);
        this.effectiveCategoryRules.set(eff?.categories || []);
      },
    });
  }

  openAddRuleDialog(scope: 'Global' | 'Hostel') {
    this.ruleForm = {
      kind: 'district',
      allOther: false,
      districtIds: [],
      admissionCategory: 'SelfFinance',
      effect: 'Block',
      note: '',
    };
    this.impactInfo.set(null);
    this.ruleModal.set({ scope });
  }

  openEditRuleDialog(row: UnifiedRuleRow) {
    this.ruleForm = {
      kind: row.kind,
      allOther: row.rawDistrict?.districtId === null,
      districtIds: row.rawDistrict?.districtId ? [row.rawDistrict.districtId] : [],
      admissionCategory: row.rawCategory?.admissionCategory || 'Merit',
      effect: row.effect,
      note: row.note || '',
    };
    this.impactInfo.set(null);
    this.ruleModal.set({ scope: row.scope, editing: row });
  }

  previewRuleSave() {
    const m = this.ruleModal();
    if (!m) return;
    const hostelId = m.scope === 'Hostel' ? this.selectedHostelId() : null;
    if (this.ruleForm.kind === 'district') {
      const districtIds = m.editing
        ? [m.editing.rawDistrict?.districtId ?? null]
        : this.ruleForm.allOther
          ? [null]
          : this.ruleForm.districtIds;
      this.elig
        .impactPreview({
          type: 'district',
          action: 'save',
          rule: {
            ruleId: m.editing?.ruleId,
            scope: m.scope,
            hostelId,
            districtIds,
            effect: this.ruleForm.effect,
            isActive: m.editing ? m.editing.isActive : true,
          },
        })
        .subscribe({ next: (res) => this.impactInfo.set(res) });
    } else {
      this.elig
        .impactPreview({
          type: 'category',
          action: 'save',
          rule: {
            ruleId: m.editing?.ruleId,
            scope: m.scope,
            hostelId,
            admissionCategory: this.ruleForm.admissionCategory,
            effect: this.ruleForm.effect,
            isActive: m.editing ? m.editing.isActive : true,
          },
        })
        .subscribe({ next: (res) => this.impactInfo.set(res) });
    }
  }

  saveRule() {
    const m = this.ruleModal();
    if (!m) return;
    const hostelId = m.scope === 'Hostel' ? this.selectedHostelId() : null;

    if (this.ruleForm.kind === 'district') {
      if (m.editing) {
        this.acting.set(true);
        this.elig
          .updateDistrictRule(m.editing.ruleId, {
            effect: this.ruleForm.effect,
            note: this.ruleForm.note,
          })
          .pipe(finalize(() => this.acting.set(false)))
          .subscribe({
            next: () => this.afterRuleChange('District rule updated.'),
            error: (err) => this.snack.open(err?.error?.message || 'Failed to update rule.', 'Close', { duration: 4000 }),
          });
      } else {
        const districtIds = this.ruleForm.allOther ? [null] : this.ruleForm.districtIds;
        if (districtIds.length === 0) {
          this.snack.open('Select at least one district or "All other districts".', 'Close', { duration: 3000 });
          return;
        }
        this.acting.set(true);
        this.elig
          .createDistrictRules({
            scope: m.scope,
            hostelId,
            districtIds,
            effect: this.ruleForm.effect,
            note: this.ruleForm.note,
          })
          .pipe(finalize(() => this.acting.set(false)))
          .subscribe({
            next: () => this.afterRuleChange('District rule(s) saved.'),
            error: (err) => this.snack.open(err?.error?.message || 'Failed to save rule.', 'Close', { duration: 4000 }),
          });
      }
    } else {
      this.acting.set(true);
      this.elig
        .upsertCategoryRule({
          scope: m.scope,
          hostelId,
          admissionCategory: this.ruleForm.admissionCategory,
          effect: this.ruleForm.effect,
          note: this.ruleForm.note,
          isActive: m.editing ? m.editing.isActive : true,
        })
        .pipe(finalize(() => this.acting.set(false)))
        .subscribe({
          next: () => this.afterRuleChange('Admission category rule saved.'),
          error: (err) => this.snack.open(err?.error?.message || 'Failed to save category rule.', 'Close', { duration: 4000 }),
        });
    }
  }

  private afterRuleChange(msg: string) {
    this.ruleModal.set(null);
    this.snack.open(msg, '✓', { duration: 2500 });
    this.loadGlobalRules();
    if (this.selectedHostelId()) this.onHostelChange(this.selectedHostelId()!);
  }

  toggleUnifiedRule(r: UnifiedRuleRow) {
    if (r.kind === 'district') {
      this.elig.updateDistrictRule(r.ruleId, { isActive: !r.isActive }).subscribe({
        next: () => this.afterRuleChange('Rule updated.'),
        error: (err) => this.snack.open(err?.error?.message || 'Failed to update rule.', 'Close', { duration: 3500 }),
      });
    } else if (r.rawCategory) {
      this.elig
        .upsertCategoryRule({
          scope: r.scope,
          hostelId: r.hostelId,
          admissionCategory: r.rawCategory.admissionCategory,
          effect: r.effect,
          note: r.note,
          isActive: !r.isActive,
        })
        .subscribe({
          next: () => this.afterRuleChange('Rule updated.'),
          error: (err) => this.snack.open(err?.error?.message || 'Failed to update rule.', 'Close', { duration: 3500 }),
        });
    }
  }

  previewDeleteRule(r: UnifiedRuleRow) {
    this.impactInfo.set(null);
    this.pendingDelete.set(r);
    this.elig
      .impactPreview({
        type: r.kind,
        action: 'delete',
        rule: r.kind === 'district' ? r.rawDistrict : r.rawCategory,
      })
      .subscribe({ next: (res) => this.impactInfo.set(res) });
  }

  confirmDeleteRule() {
    const r = this.pendingDelete();
    if (!r) return;
    this.acting.set(true);
    const req$ = r.kind === 'district'
      ? this.elig.deleteDistrictRule(r.ruleId)
      : this.elig.deleteCategoryRule(r.ruleId);

    req$
      .pipe(finalize(() => this.acting.set(false)))
      .subscribe({
        next: () => {
          this.pendingDelete.set(null);
          this.snack.open('Rule deleted.', '✓', { duration: 2500 });
          this.loadGlobalRules();
          if (this.selectedHostelId()) this.onHostelChange(this.selectedHostelId()!);
        },
        error: (err) => this.snack.open(err?.error?.message || 'Failed to delete rule.', 'Close', { duration: 3500 }),
      });
  }

  executeRunCheck() {
    this.acting.set(true);
    this.elig
      .runEligibilityCheck()
      .pipe(finalize(() => this.acting.set(false)))
      .subscribe({
        next: (res) => {
          this.confirmRunCheck.set(false);
          this.runSummary.set(res);
          this.snack.open(`Checked ${res.checked} application(s); ${res.movedToIneligible} moved to Not Eligible.`, '✓', { duration: 4000 });
        },
        error: (err) => this.snack.open(err?.error?.message || 'Eligibility check failed.', 'Close', { duration: 4000 }),
      });
  }
}
