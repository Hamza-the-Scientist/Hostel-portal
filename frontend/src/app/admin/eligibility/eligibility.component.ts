import { Component, OnInit, inject, signal } from '@angular/core';
import { CommonModule } from '@angular/common';
import { FormsModule } from '@angular/forms';
import { MatIconModule } from '@angular/material/icon';
import { MatSnackBar, MatSnackBarModule } from '@angular/material/snack-bar';
import { finalize } from 'rxjs/operators';
import {
  CategoryRuleDto,
  DistrictRuleDto,
  EligibilityRule,
  EligibilityService,
} from '../../core/admin/eligibility.service';

@Component({
  selector: 'app-eligibility',
  standalone: true,
  imports: [CommonModule, FormsModule, MatIconModule, MatSnackBarModule],
  template: `
    <div class="elig-page">
      <div class="page-header">
        <div>
          <h2 class="page-title">Eligibility Rules &amp; Policy Engine</h2>
          <p class="page-subtitle">Configure global and hostel-specific district, admission category, and academic rules.</p>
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

      <!-- SECTION 1: GLOBAL DISTRICT RULES -->
      <div class="section-card">
        <div class="section-head">
          <div>
            <h3>1. Global District Rules</h3>
            <p class="muted">Applies to all hostels unless overridden by a hostel-specific rule.</p>
          </div>
          <button type="button" class="btn-primary" (click)="openAddDistrictDialog('Global')">+ Add Global District Rule</button>
        </div>

        <div class="empty-note" *ngIf="globalDistrictRules().length === 0">
          No global district rules configured. By default, all districts are allowed.
        </div>

        <table class="data-table" *ngIf="globalDistrictRules().length > 0">
          <thead>
            <tr>
              <th>District</th>
              <th>Effect</th>
              <th>Note</th>
              <th>Active</th>
              <th>Actions</th>
            </tr>
          </thead>
          <tbody>
            <tr *ngFor="let r of globalDistrictRules()">
              <td><strong>{{ r.districtName }}</strong></td>
              <td>
                <span class="effect-badge" [class.allow]="r.effect === 'Allow'" [class.block]="r.effect === 'Block'">{{ r.effect }}</span>
              </td>
              <td>{{ r.note || '—' }}</td>
              <td>
                <input type="checkbox" [checked]="r.isActive" (change)="toggleDistrictRule(r)" />
              </td>
              <td class="actions-td">
                <button type="button" class="btn-sm" (click)="flipDistrictEffect(r)">Switch to {{ r.effect === 'Allow' ? 'Block' : 'Allow' }}</button>
                <button type="button" class="btn-sm danger" (click)="previewDeleteDistrict(r)">Delete</button>
              </td>
            </tr>
          </tbody>
        </table>
      </div>

      <!-- SECTION 2: HOSTEL-SPECIFIC RULES + EFFECTIVE RULES -->
      <div class="section-card">
        <div class="section-head">
          <div>
            <h3>2. Hostel-Specific District Rules</h3>
            <p class="muted">Overrides global district rules for the selected hostel.</p>
          </div>
          <div class="head-controls">
            <select [ngModel]="selectedHostelId()" (ngModelChange)="onHostelChange($event)">
              <option *ngFor="let h of hostels()" [ngValue]="h.hostelId">{{ h.name }} ({{ h.gender }})</option>
            </select>
            <button type="button" class="btn-primary" [disabled]="!selectedHostelId()" (click)="openAddDistrictDialog('Hostel')">
              + Add Hostel Rule
            </button>
          </div>
        </div>

        <div class="empty-note" *ngIf="hostelDistrictRules().length === 0">
          No hostel-specific district rules for this hostel.
        </div>

        <table class="data-table" *ngIf="hostelDistrictRules().length > 0">
          <thead>
            <tr>
              <th>District</th>
              <th>Effect</th>
              <th>Note</th>
              <th>Active</th>
              <th>Actions</th>
            </tr>
          </thead>
          <tbody>
            <tr *ngFor="let r of hostelDistrictRules()">
              <td><strong>{{ r.districtName }}</strong></td>
              <td>
                <span class="effect-badge" [class.allow]="r.effect === 'Allow'" [class.block]="r.effect === 'Block'">{{ r.effect }}</span>
              </td>
              <td>{{ r.note || '—' }}</td>
              <td>
                <input type="checkbox" [checked]="r.isActive" (change)="toggleDistrictRule(r)" />
              </td>
              <td class="actions-td">
                <button type="button" class="btn-sm" (click)="flipDistrictEffect(r)">Switch to {{ r.effect === 'Allow' ? 'Block' : 'Allow' }}</button>
                <button type="button" class="btn-sm danger" (click)="previewDeleteDistrict(r)">Delete</button>
              </td>
            </tr>
          </tbody>
        </table>

        <div class="sub-section" *ngIf="effectiveRules().length > 0">
          <h4>Effective Rules for Selected Hostel (Read-Only)</h4>
          <div class="effective-grid">
            <div *ngFor="let ef of effectiveRules()" class="eff-chip" [class.eff-block]="ef.effect === 'Block'">
              <span class="eff-dist">{{ ef.districtName }}</span>
              <span class="eff-val">{{ ef.effect === 'Allow' ? 'Allowed' : 'Blocked' }} ({{ ef.source }})</span>
            </div>
          </div>
        </div>
      </div>

      <!-- SECTION 3: ADMISSION CATEGORY RULES -->
      <div class="section-card">
        <div class="section-head">
          <div>
            <h3>3. Admission Category Rules</h3>
            <p class="muted">Control eligibility by Merit, Self Finance, or Evening admission category (Global or selected Hostel).</p>
          </div>
        </div>

        <table class="data-table">
          <thead>
            <tr>
              <th>Category</th>
              <th>Global Effect</th>
              <th>Global Active</th>
              <th>Selected Hostel Effect</th>
              <th>Hostel Active</th>
            </tr>
          </thead>
          <tbody>
            <tr *ngFor="let cat of categories">
              <td><strong>{{ cat === 'SelfFinance' ? 'Self Finance' : cat }}</strong></td>
              <td>
                <select [ngModel]="getCatRule('Global', cat).effect" (ngModelChange)="saveCategoryRule('Global', cat, $event, getCatRule('Global', cat).isActive)">
                  <option value="Allow">Allow</option>
                  <option value="Block">Block</option>
                </select>
              </td>
              <td>
                <input type="checkbox" [checked]="getCatRule('Global', cat).isActive" (change)="saveCategoryRule('Global', cat, getCatRule('Global', cat).effect, $any($event.target).checked)" />
              </td>
              <td>
                <select [disabled]="!selectedHostelId()" [ngModel]="getCatRule('Hostel', cat).effect" (ngModelChange)="saveCategoryRule('Hostel', cat, $event, getCatRule('Hostel', cat).isActive)">
                  <option value="Allow">Allow</option>
                  <option value="Block">Block</option>
                </select>
              </td>
              <td>
                <input type="checkbox" [disabled]="!selectedHostelId()" [ngModel]="getCatRule('Hostel', cat).isActive" (change)="saveCategoryRule('Hostel', cat, getCatRule('Hostel', cat).effect, $any($event.target).checked)" />
              </td>
            </tr>
          </tbody>
        </table>
      </div>

      <!-- SECTION 4: ACADEMIC YEAR, PROGRAM, MIN CPN & CAMPUS RULES -->
      <div class="section-card">
        <div class="section-head">
          <div>
            <h3>4. Academic Year, Program, Min CPN &amp; Campus Rules (Selected Hostel)</h3>
            <p class="muted">Additional criteria enforced by EligibilityService.evaluate().</p>
          </div>
          <button type="button" class="btn-outline" [disabled]="!selectedHostelId()" (click)="showLegacyModal.set(true)">+ Add Academic / CPN Rule</button>
        </div>

        <div class="empty-note" *ngIf="legacyRules().length === 0">No academic/CPN/campus rules configured for this hostel.</div>
        <table class="data-table" *ngIf="legacyRules().length > 0">
          <thead>
            <tr>
              <th>Type</th>
              <th>Mode</th>
              <th>Values</th>
              <th>Active</th>
              <th>Actions</th>
            </tr>
          </thead>
          <tbody>
            <tr *ngFor="let lr of legacyRules()">
              <td><strong>{{ lr.ruleType }}</strong></td>
              <td>{{ lr.mode }}</td>
              <td>{{ lr.values.join(', ') }}</td>
              <td><input type="checkbox" [checked]="lr.isActive" (change)="toggleLegacyRule(lr)" /></td>
              <td><button type="button" class="btn-sm danger" (click)="deleteLegacyRule(lr.ruleId)">Delete</button></td>
            </tr>
          </tbody>
        </table>
      </div>

      <!-- SECTION 5: CHECK A STUDENT TOOL -->
      <div class="section-card">
        <div class="section-head">
          <div>
            <h3>5. Check a Student Tool</h3>
            <p class="muted">Test per-hostel eligibility and reasons for any registered student.</p>
          </div>
          <div class="head-controls">
            <select [(ngModel)]="checkStudentId">
              <option [ngValue]="null">-- Select Student --</option>
              <option *ngFor="let s of students()" [ngValue]="s.studentId">{{ s.name }} ({{ s.rollNumber }}) - {{ s.district }}</option>
            </select>
            <button type="button" class="btn-primary" [disabled]="!checkStudentId || checkingStudent()" (click)="runCheckStudent()">
              {{ checkingStudent() ? 'Checking...' : 'Evaluate Student' }}
            </button>
          </div>
        </div>

        <div *ngIf="studentEvalResult() as se" class="check-results">
          <div class="check-meta">
            <span>District: <strong>{{ se.student?.districtName }}</strong></span>
            <span>Category: <strong>{{ se.student?.admissionCategory }}</strong></span>
            <span>Gender: <strong>{{ se.student?.gender }}</strong></span>
          </div>
          <div class="effective-grid">
            <div *ngFor="let h of se.hostels" class="eff-chip" [class.eff-block]="!h.eligible">
              <span class="eff-dist">{{ h.name }}</span>
              <span class="eff-val">{{ h.eligible ? 'Eligible' : ('Blocked: ' + (h.reasons?.[0] || h.eligibilityReason)) }}</span>
            </div>
          </div>
        </div>
      </div>

      <!-- ADD DISTRICT RULE MODAL (with Multi-Select + Impact Preview) -->
      <div class="modal-backdrop" *ngIf="addDistModal()" (click)="addDistModal.set(null)">
        <div class="modal-card" (click)="$event.stopPropagation()">
          <h3>Add {{ addDistModal()?.scope }} District Rule</h3>

          <div class="form-field">
            <label>
              <input type="checkbox" [(ngModel)]="distForm.allOther" />
              Apply to "All other districts" (wildcard)
            </label>
          </div>

          <div class="form-field" *ngIf="!distForm.allOther">
            <label>Select Districts (Ctrl/Shift for multiple)</label>
            <select multiple size="7" [(ngModel)]="distForm.districtIds" class="multi-select">
              <option *ngFor="let d of districts()" [ngValue]="d.districtId">{{ d.name }}</option>
            </select>
          </div>

          <div class="form-field">
            <label>Effect</label>
            <select [(ngModel)]="distForm.effect">
              <option value="Block">Block</option>
              <option value="Allow">Allow</option>
            </select>
          </div>

          <div class="form-field">
            <label>Note (optional)</label>
            <input type="text" [(ngModel)]="distForm.note" placeholder="e.g. Policy for local districts" />
          </div>

          <div *ngIf="impactInfo() as imp" class="impact-box">
            <strong>Impact Preview:</strong> This will affect <strong>{{ imp.totalAffected }}</strong> application(s):
            {{ imp.notYetVerified }} not yet verified, {{ imp.underProcess }} under process.
          </div>

          <div class="modal-actions">
            <button type="button" class="btn-outline" (click)="addDistModal.set(null)">Cancel</button>
            <button type="button" class="btn-outline" (click)="previewDistrictSave()">Preview Impact</button>
            <button type="button" class="btn-primary" [disabled]="acting()" (click)="saveDistrictRule()">
              {{ acting() ? 'Saving...' : 'Save Rule' }}
            </button>
          </div>
        </div>
      </div>

      <!-- DELETE IMPACT CONFIRMATION MODAL -->
      <div class="modal-backdrop" *ngIf="pendingDelete() as pd" (click)="pendingDelete.set(null)">
        <div class="modal-card" (click)="$event.stopPropagation()">
          <h3>Confirm Delete Rule</h3>
          <p>Delete {{ pd.scope }} rule for <strong>{{ pd.districtName }}</strong> ({{ pd.effect }})?</p>
          <div *ngIf="impactInfo() as imp" class="impact-box">
            <strong>Impact Preview:</strong> This will affect <strong>{{ imp.totalAffected }}</strong> application(s):
            {{ imp.notYetVerified }} not yet verified, {{ imp.underProcess }} under process.
          </div>
          <div class="modal-actions">
            <button type="button" class="btn-outline" (click)="pendingDelete.set(null)">Cancel</button>
            <button type="button" class="btn-sm danger" style="padding:0.5rem 1rem;" [disabled]="acting()" (click)="confirmDeleteDistrict()">
              {{ acting() ? 'Deleting...' : 'Confirm Delete' }}
            </button>
          </div>
        </div>
      </div>

      <!-- LEGACY ACADEMIC/CPN MODAL -->
      <div class="modal-backdrop" *ngIf="showLegacyModal()" (click)="showLegacyModal.set(false)">
        <div class="modal-card" (click)="$event.stopPropagation()">
          <h3>Add Academic / CPN / Campus Rule</h3>
          <div class="form-field">
            <label>Rule Type</label>
            <select [(ngModel)]="legacyForm.ruleType">
              <option value="MinCpn">MinCpn</option>
              <option value="Program">Program</option>
              <option value="AcademicYear">AcademicYear</option>
              <option value="Campus">Campus</option>
            </select>
          </div>
          <div class="form-field">
            <label>Mode</label>
            <select [(ngModel)]="legacyForm.mode">
              <option value="Include">Include</option>
              <option value="Exclude">Exclude</option>
            </select>
          </div>
          <div class="form-field">
            <label>Values (comma-separated, e.g. 60 or 2025-2026)</label>
            <input type="text" [(ngModel)]="legacyForm.valuesText" placeholder="e.g. 65" />
          </div>
          <div class="modal-actions">
            <button type="button" class="btn-outline" (click)="showLegacyModal.set(false)">Cancel</button>
            <button type="button" class="btn-primary" [disabled]="acting() || !legacyForm.valuesText.trim()" (click)="saveLegacyRule()">Save</button>
          </div>
        </div>
      </div>

      <!-- RUN ELIGIBILITY CHECK CONFIRMATION MODAL -->
      <div class="modal-backdrop" *ngIf="confirmRunCheck()" (click)="confirmRunCheck.set(false)">
        <div class="modal-card" (click)="$event.stopPropagation()">
          <h3>Run Eligibility Check</h3>
          <p>This will re-evaluate all active pre-allocation applications against current rules and move failing ones to <strong>Not Eligible</strong> with a student notification.</p>
          <div class="modal-actions">
            <button type="button" class="btn-outline" (click)="confirmRunCheck.set(false)">Cancel</button>
            <button type="button" class="btn-primary" [disabled]="acting()" (click)="executeRunCheck()">
              {{ acting() ? 'Running...' : 'Confirm & Run' }}
            </button>
          </div>
        </div>
      </div>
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
    .data-table { width: 100%; border-collapse: collapse; font-size: 0.86rem; }
    .data-table th { background: #015C3A; color: #fff; text-align: left; padding: 0.55rem 0.75rem; font-weight: 700; }
    .data-table td { padding: 0.55rem 0.75rem; border-bottom: 1px solid #e2e8f0; }
    .actions-td { display: flex; gap: 0.4rem; flex-wrap: wrap; }
    .effect-badge { padding: 0.18rem 0.6rem; border-radius: 999px; font-size: 0.75rem; font-weight: 700; }
    .effect-badge.allow { background: #dcfce7; color: #166534; }
    .effect-badge.block { background: #fee2e2; color: #991b1b; }
    .sub-section { margin-top: 1.15rem; }
    .sub-section h4 { margin: 0 0 0.6rem; color: #013828; font-size: 0.92rem; }
    .effective-grid { display: grid; grid-template-columns: repeat(auto-fill, minmax(220px, 1fr)); gap: 0.5rem; }
    .eff-chip { background: #f4fbf7; border: 1px solid #b7d8c4; border-radius: 8px; padding: 0.45rem 0.65rem; display: flex; flex-direction: column; font-size: 0.78rem; }
    .eff-chip.eff-block { background: #fef2f2; border-color: #fecaca; color: #991b1b; }
    .eff-dist { font-weight: 700; }
    .eff-val { font-size: 0.73rem; }
    .check-results { margin-top: 0.75rem; display: flex; flex-direction: column; gap: 0.75rem; }
    .check-meta { display: flex; gap: 1.5rem; flex-wrap: wrap; font-size: 0.88rem; background: #f8fafc; padding: 0.65rem 0.9rem; border-radius: 8px; }
    .modal-backdrop { position: fixed; inset: 0; background: rgba(0,0,0,0.45); display: flex; align-items: center; justify-content: center; z-index: 1100; }
    .modal-card { background: #fff; border-radius: 14px; padding: 1.5rem; max-width: 480px; width: 92%; box-shadow: 0 12px 32px rgba(0,0,0,0.22); display: flex; flex-direction: column; gap: 0.85rem; }
    .modal-card h3 { margin: 0; color: #013828; }
    .form-field { display: flex; flex-direction: column; gap: 0.3rem; font-size: 0.86rem; }
    .form-field select, .form-field input[type=text] { padding: 0.45rem 0.7rem; border: 1px solid #cbd5e1; border-radius: 8px; }
    .multi-select { min-height: 140px; }
    .impact-box { background: #fefce8; border: 1px solid #fde047; color: #713f12; border-radius: 8px; padding: 0.65rem 0.85rem; font-size: 0.84rem; }
    .modal-actions { display: flex; justify-content: flex-end; gap: 0.55rem; margin-top: 0.25rem; }
  `],
})
export class EligibilityComponent implements OnInit {
  private elig = inject(EligibilityService);
  private snack = inject(MatSnackBar);

  readonly categories: Array<'Merit' | 'SelfFinance' | 'Evening'> = ['Merit', 'SelfFinance', 'Evening'];

  readonly hostels = signal<any[]>([]);
  readonly districts = signal<Array<{ districtId: number; name: string; province: string }>>([]);
  readonly students = signal<any[]>([]);
  readonly selectedHostelId = signal<number | null>(null);

  readonly globalDistrictRules = signal<DistrictRuleDto[]>([]);
  readonly hostelDistrictRules = signal<DistrictRuleDto[]>([]);
  readonly effectiveRules = signal<any[]>([]);
  readonly globalCategoryRules = signal<CategoryRuleDto[]>([]);
  readonly hostelCategoryRules = signal<CategoryRuleDto[]>([]);
  readonly legacyRules = signal<EligibilityRule[]>([]);

  readonly acting = signal(false);
  readonly checkingStudent = signal(false);
  readonly confirmRunCheck = signal(false);
  readonly runSummary = signal<any>(null);
  readonly studentEvalResult = signal<any>(null);

  readonly addDistModal = signal<{ scope: 'Global' | 'Hostel' } | null>(null);
  readonly pendingDelete = signal<DistrictRuleDto | null>(null);
  readonly showLegacyModal = signal(false);
  readonly impactInfo = signal<{ totalAffected: number; notYetVerified: number; underProcess: number } | null>(null);

  checkStudentId: number | null = null;
  distForm: { allOther: boolean; districtIds: number[]; effect: 'Allow' | 'Block'; note: string } = {
    allOther: false,
    districtIds: [],
    effect: 'Block',
    note: '',
  };
  legacyForm = { ruleType: 'MinCpn' as any, mode: 'Include' as 'Include' | 'Exclude', valuesText: '' };

  ngOnInit() {
    this.elig.getDistrictObjects().subscribe({ next: (d) => this.districts.set(d) });
    this.elig.getStudents().subscribe({ next: (s) => this.students.set(s || []) });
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

  loadGlobalRules() {
    this.elig.getDistrictRules('Global').subscribe({ next: (r) => this.globalDistrictRules.set(r) });
    this.elig.getCategoryRules('Global').subscribe({ next: (r) => this.globalCategoryRules.set(r) });
  }

  onHostelChange(hostelId: number) {
    this.selectedHostelId.set(hostelId);
    if (!hostelId) return;
    this.elig.getDistrictRules('Hostel', hostelId).subscribe({ next: (r) => this.hostelDistrictRules.set(r) });
    this.elig.getEffectiveDistrictRules(hostelId).subscribe({ next: (r) => this.effectiveRules.set(r) });
    this.elig.getCategoryRules('Hostel', hostelId).subscribe({ next: (r) => this.hostelCategoryRules.set(r) });
    this.elig.getRulesByHostel(hostelId).subscribe({ next: (r) => this.legacyRules.set(r) });
  }

  openAddDistrictDialog(scope: 'Global' | 'Hostel') {
    this.distForm = { allOther: false, districtIds: [], effect: 'Block', note: '' };
    this.impactInfo.set(null);
    this.addDistModal.set({ scope });
  }

  previewDistrictSave() {
    const m = this.addDistModal();
    if (!m) return;
    const districtIds = this.distForm.allOther ? [null] : this.distForm.districtIds;
    this.elig
      .impactPreview({
        type: 'district',
        action: 'save',
        rule: {
          scope: m.scope,
          hostelId: m.scope === 'Hostel' ? this.selectedHostelId() : null,
          districtIds,
          effect: this.distForm.effect,
          isActive: true,
        },
      })
      .subscribe({ next: (res) => this.impactInfo.set(res) });
  }

  saveDistrictRule() {
    const m = this.addDistModal();
    if (!m) return;
    const districtIds = this.distForm.allOther ? [null] : this.distForm.districtIds;
    if (districtIds.length === 0) {
      this.snack.open('Select at least one district or "All other districts".', 'Close', { duration: 3000 });
      return;
    }
    this.acting.set(true);
    this.elig
      .createDistrictRules({
        scope: m.scope,
        hostelId: m.scope === 'Hostel' ? this.selectedHostelId() : null,
        districtIds,
        effect: this.distForm.effect,
        note: this.distForm.note,
      })
      .pipe(finalize(() => this.acting.set(false)))
      .subscribe({
        next: () => {
          this.addDistModal.set(null);
          this.snack.open('District rule(s) saved.', '✓', { duration: 2500 });
          this.loadGlobalRules();
          if (this.selectedHostelId()) this.onHostelChange(this.selectedHostelId()!);
        },
        error: (err) => this.snack.open(err?.error?.message || 'Failed to save rule.', 'Close', { duration: 4000 }),
      });
  }

  toggleDistrictRule(r: DistrictRuleDto) {
    if (!r.ruleId) return;
    this.elig.updateDistrictRule(r.ruleId, { isActive: !r.isActive }).subscribe({
      next: () => {
        this.snack.open('Rule updated.', '✓', { duration: 2000 });
        this.loadGlobalRules();
        if (this.selectedHostelId()) this.onHostelChange(this.selectedHostelId()!);
      },
      error: (err) => this.snack.open(err?.error?.message || 'Failed to update rule.', 'Close', { duration: 3500 }),
    });
  }

  flipDistrictEffect(r: DistrictRuleDto) {
    if (!r.ruleId) return;
    const nextEffect = r.effect === 'Allow' ? 'Block' : 'Allow';
    this.elig.updateDistrictRule(r.ruleId, { effect: nextEffect }).subscribe({
      next: () => {
        this.snack.open(`Switched to ${nextEffect}.`, '✓', { duration: 2000 });
        this.loadGlobalRules();
        if (this.selectedHostelId()) this.onHostelChange(this.selectedHostelId()!);
      },
      error: (err) => this.snack.open(err?.error?.message || 'Failed to update rule.', 'Close', { duration: 3500 }),
    });
  }

  previewDeleteDistrict(r: DistrictRuleDto) {
    this.impactInfo.set(null);
    this.pendingDelete.set(r);
    this.elig
      .impactPreview({ type: 'district', action: 'delete', rule: r })
      .subscribe({ next: (res) => this.impactInfo.set(res) });
  }

  confirmDeleteDistrict() {
    const r = this.pendingDelete();
    if (!r?.ruleId) return;
    this.acting.set(true);
    this.elig
      .deleteDistrictRule(r.ruleId)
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

  getCatRule(scope: 'Global' | 'Hostel', cat: string): { effect: 'Allow' | 'Block'; isActive: boolean } {
    const list = scope === 'Global' ? this.globalCategoryRules() : this.hostelCategoryRules();
    const found = list.find((r) => r.admissionCategory === cat);
    return found ? { effect: found.effect, isActive: found.isActive } : { effect: 'Allow', isActive: false };
  }

  saveCategoryRule(scope: 'Global' | 'Hostel', cat: 'Merit' | 'SelfFinance' | 'Evening', effect: 'Allow' | 'Block', isActive: boolean) {
    this.elig
      .upsertCategoryRule({
        scope,
        hostelId: scope === 'Hostel' ? this.selectedHostelId() : null,
        admissionCategory: cat,
        effect,
        isActive,
      })
      .subscribe({
        next: () => {
          this.snack.open(`${scope} ${cat} rule saved.`, '✓', { duration: 2000 });
          this.loadGlobalRules();
          if (this.selectedHostelId()) this.onHostelChange(this.selectedHostelId()!);
        },
        error: (err) => this.snack.open(err?.error?.message || 'Failed to save category rule.', 'Close', { duration: 3500 }),
      });
  }

  saveLegacyRule() {
    const hid = this.selectedHostelId();
    if (!hid) return;
    const values = this.legacyForm.valuesText.split(',').map((v) => v.trim()).filter(Boolean);
    if (!values.length) return;
    this.acting.set(true);
    this.elig
      .createRule({ hostelId: hid, ruleType: this.legacyForm.ruleType, mode: this.legacyForm.mode, values, isActive: true })
      .pipe(finalize(() => this.acting.set(false)))
      .subscribe({
        next: () => {
          this.showLegacyModal.set(false);
          this.legacyForm.valuesText = '';
          this.snack.open('Academic/CPN rule added.', '✓', { duration: 2500 });
          this.onHostelChange(hid);
        },
        error: (err) => this.snack.open(err?.error?.message || 'Failed to add rule.', 'Close', { duration: 3500 }),
      });
  }

  toggleLegacyRule(lr: EligibilityRule) {
    if (!lr.ruleId) return;
    this.elig.updateRule(lr.ruleId, { isActive: !lr.isActive }).subscribe({
      next: () => {
        if (this.selectedHostelId()) this.onHostelChange(this.selectedHostelId()!);
      },
    });
  }

  deleteLegacyRule(ruleId?: number) {
    if (!ruleId) return;
    this.elig.deleteRule(ruleId).subscribe({
      next: () => {
        this.snack.open('Rule deleted.', '✓', { duration: 2000 });
        if (this.selectedHostelId()) this.onHostelChange(this.selectedHostelId()!);
      },
    });
  }

  runCheckStudent() {
    if (!this.checkStudentId) return;
    this.checkingStudent.set(true);
    this.elig
      .checkStudent(this.checkStudentId)
      .pipe(finalize(() => this.checkingStudent.set(false)))
      .subscribe({
        next: (res) => this.studentEvalResult.set(res),
        error: (err) => this.snack.open(err?.error?.message || 'Check failed.', 'Close', { duration: 3500 }),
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
