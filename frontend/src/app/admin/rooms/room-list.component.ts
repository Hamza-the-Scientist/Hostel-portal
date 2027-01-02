// src/app/admin/rooms/room-list.component.ts
import { Component, computed, inject, OnInit, signal } from '@angular/core';
import { CommonModule } from '@angular/common';
import { FormsModule } from '@angular/forms';
import { ActivatedRoute, Router } from '@angular/router';
import { MatDialog, MatDialogModule } from '@angular/material/dialog';
import { MatIconModule } from '@angular/material/icon';
import { MatButtonModule } from '@angular/material/button';
import { ToastService } from '../../core/toast.service';
import { finalize } from 'rxjs/operators';
import { AdminService } from '../../core/admin/admin.service';
import {
  BedDetailDto,
  RoomDetailDto,
  RoomHostelSummaryDto,
  RoomOverviewDto,
  RoomStatus,
} from '../../core/models/admin.model';
import { StudentAvatarComponent } from '../../shared/student-avatar/student-avatar.component';
import { StudentDetailsDialogComponent } from '../shared/student-details/student-details.component';
import { ModalShellComponent } from '../../shared/modal-shell/modal-shell.component';

interface HostelRoomGroup {
  hostelId: number | null;
  hostelName: string;
  rooms: RoomOverviewDto[];
}

@Component({
  selector: 'app-room-list',
  standalone: true,
  imports: [CommonModule, FormsModule, MatDialogModule, MatIconModule, MatButtonModule, StudentAvatarComponent, ModalShellComponent],
  template: `
    <div class="rooms-page">
      <!-- Page Header -->
      <div class="page-header">
        <div>
          <h2 class="page-title">Rooms & Bed Occupancy</h2>
          <p class="page-subtitle">
            Browse hostels, filter rooms by occupancy, and inspect bed assignments
          </p>
        </div>
        <div class="summary-pill" *ngIf="hostels().length > 0">
          <mat-icon>bed</mat-icon>
          <span>{{ totalVacantBeds() }} Vacant Bed{{ totalVacantBeds() === 1 ? '' : 's' }} Total</span>
        </div>
      </div>

      <!-- Loading Bar -->
      <div class="loading-bar" *ngIf="loading()">
        <div class="loading-bar-inner"></div>
      </div>

      <!-- LEVEL 1: HOSTEL LIST -->
      <ng-container *ngIf="level() === 1">
        <div class="empty-state" *ngIf="!loading() && hostels().length === 0">
          <mat-icon class="empty-icon">apartment</mat-icon>
          <h3>No Hostels Found</h3>
          <p>No hostels are currently configured in the system.</p>
        </div>

        <div class="hostels-grid" *ngIf="!loading() && hostels().length > 0">
          <div
            class="hostel-card"
            *ngFor="let h of hostels()"
            role="button"
            tabindex="0"
            (click)="selectHostel(h)"
            (keydown.enter)="selectHostel(h)"
          >
            <div class="hostel-card__top">
              <div class="hostel-card__title-wrap">
                <h3 class="hostel-card__name">{{ h.name }}</h3>
                <span
                  class="gender-badge"
                  [class.gender-male]="h.gender === 'Male'"
                  [class.gender-female]="h.gender === 'Female'"
                >
                  {{ h.gender }}
                </span>
              </div>
              <mat-icon class="hostel-card__arrow">chevron_right</mat-icon>
            </div>

            <div class="hostel-stats">
              <div class="stat-box">
                <span class="stat-label">Rooms</span>
                <span class="stat-val">{{ h.totalRooms }}</span>
              </div>
              <div class="stat-box">
                <span class="stat-label">Total Beds</span>
                <span class="stat-val">{{ h.totalBeds }}</span>
              </div>
              <div class="stat-box">
                <span class="stat-label">Occupied</span>
                <span class="stat-val occupied">{{ h.occupiedBeds }}</span>
              </div>
              <div class="stat-box">
                <span class="stat-label">Vacant</span>
                <span class="stat-val vacant">{{ h.vacantBeds }}</span>
              </div>
            </div>

            <div class="occupancy-bar-wrap">
              <div class="occupancy-bar-meta">
                <span>Occupancy</span>
                <span>{{ getOccupancyPercent(h) }}%</span>
              </div>
              <div class="occupancy-bar">
                <div
                  class="occupancy-bar__fill"
                  [style.width.%]="getOccupancyPercent(h)"
                ></div>
              </div>
            </div>
          </div>
        </div>
      </ng-container>

      <!-- LEVEL 2: ROOMS LIST -->
      <ng-container *ngIf="level() === 2">
        <!-- Breadcrumb -->
        <nav class="breadcrumb" aria-label="Breadcrumb">
          <button type="button" class="breadcrumb-link" (click)="goToHostels()">
            <mat-icon>apartment</mat-icon>
            Hostels
          </button>
          <span class="breadcrumb-sep">&gt;</span>
          <span class="breadcrumb-current">
            {{ selectedHostel() ? selectedHostel()!.name : 'All Hostels' }}
          </span>
        </nav>

        <!-- Main Filter Bar -->
        <div class="filter-card">
          <div class="filter-row">
            <div class="filter-group">
              <label for="roomStatusFilter">Status</label>
              <select
                id="roomStatusFilter"
                [value]="statusFilter()"
                (change)="onStatusFilterChange($event)"
              >
                <option value="all">All</option>
                <option value="vacant">Vacant</option>
                <option value="partial">Partially Occupied</option>
                <option value="full">Full</option>
                <option value="maintenance">Maintenance</option>
              </select>
            </div>

            <div class="filter-group">
              <label for="roomBlockFilter">Block</label>
              <select
                id="roomBlockFilter"
                [value]="blockFilter()"
                (change)="onBlockFilterChange($event)"
              >
                <option value="all">All Blocks</option>
                <option *ngFor="let b of availableBlocks()" [value]="b">{{ b }}</option>
              </select>
            </div>

            <div class="filter-group">
              <label for="roomFloorFilter">Floor</label>
              <select
                id="roomFloorFilter"
                [value]="floorFilter()"
                (change)="onFloorFilterChange($event)"
              >
                <option value="all">All Floors</option>
                <option *ngFor="let f of availableFloors()" [value]="f">Floor {{ f }}</option>
              </select>
            </div>

            <div class="filter-group filter-group--search">
              <label for="roomSearchInput">Room Number</label>
              <div class="search-input-wrap">
                <mat-icon class="search-icon">search</mat-icon>
                <input
                  id="roomSearchInput"
                  type="text"
                  [value]="searchTerm()"
                  (input)="onSearchInput($event)"
                  placeholder="Search room #..."
                />
              </div>
            </div>
          </div>

          <!-- Live Counter -->
          <div class="live-counter-bar">
            <span class="live-counter-text">
              <strong>{{ filteredRooms().length }}</strong> room{{ filteredRooms().length === 1 ? '' : 's' }} shown:
              <span class="counter-chip chip-vacant">{{ statusCounts().vacant }} vacant</span>,
              <span class="counter-chip chip-partial">{{ statusCounts().partial }} partial</span>,
              <span class="counter-chip chip-full">{{ statusCounts().full }} full</span>
              <ng-container *ngIf="statusCounts().maintenance > 0">
                , <span class="counter-chip chip-maint">{{ statusCounts().maintenance }} maintenance</span>
              </ng-container>
            </span>
            <button
              type="button"
              class="btn-reset"
              *ngIf="hasActiveFilters()"
              (click)="resetFilters()"
            >
              Reset Filters
            </button>
          </div>
        </div>

        <!-- Empty State -->
        <div class="empty-state" *ngIf="!loading() && filteredRooms().length === 0">
          <mat-icon class="empty-icon">meeting_room</mat-icon>
          <h3>No Rooms Found</h3>
          <p>Try adjusting the status, block, floor, or room number filter.</p>
        </div>

        <!-- Grouped by Hostel when no single hostel is selected (e.g. /admin/rooms?filter=vacant) -->
        <ng-container *ngIf="!loading() && filteredRooms().length > 0">
          <div class="hostel-group" *ngFor="let grp of groupedRooms()">
            <div class="hostel-group__header" *ngIf="!selectedHostel()">
              <mat-icon>apartment</mat-icon>
              <span>{{ grp.hostelName || 'Unassigned Hostel' }}</span>
              <span class="group-count">{{ grp.rooms.length }} room{{ grp.rooms.length === 1 ? '' : 's' }}</span>
            </div>

            <div class="table-wrapper">
              <table class="rooms-table">
                <thead>
                  <tr>
                    <th *ngIf="!selectedHostel()">Hostel</th>
                    <th>Room #</th>
                    <th>Block</th>
                    <th>Floor</th>
                    <th>Capacity (Beds)</th>
                    <th>Occupied Beds</th>
                    <th>Status</th>
                    <th>Action</th>
                  </tr>
                </thead>
                <tbody>
                  <tr
                    *ngFor="let r of grp.rooms"
                    class="room-row"
                    tabindex="0"
                    (click)="openRoom(r)"
                    (keydown.enter)="openRoom(r)"
                  >
                    <td *ngIf="!selectedHostel()">
                      <span class="hostel-name-cell">{{ r.hostelName || '—' }}</span>
                    </td>
                    <td>
                      <span class="room-number-badge">Room {{ r.roomNumber }}</span>
                    </td>
                    <td>{{ r.block || '—' }}</td>
                    <td>{{ r.floor !== null && r.floor !== undefined ? 'Floor ' + r.floor : '—' }}</td>
                    <td>{{ r.capacity }}</td>
                    <td>{{ r.occupiedCount }}</td>
                    <td>
                      <span class="status-badge" [ngClass]="getRoomStatusClass(r.status)">
                        {{ r.status }}
                      </span>
                    </td>
                    <td>
                      <div class="action-row-btns">
                        <button
                          type="button"
                          class="btn-inspect"
                          (click)="openRoom(r); $event.stopPropagation()"
                        >
                          <mat-icon>visibility</mat-icon>
                          View Beds
                        </button>
                        <button
                          type="button"
                          class="btn-edit-room"
                          title="Edit Room"
                          (click)="openEditRoom(r); $event.stopPropagation()"
                        >
                          <mat-icon>edit</mat-icon>
                        </button>
                      </div>
                    </td>
                  </tr>
                </tbody>
              </table>
            </div>
          </div>
        </ng-container>
      </ng-container>

      <!-- LEVEL 3: ROOM DETAIL MODAL -->
      <app-modal-shell
        *ngIf="roomDetailOpen()"
        [title]="'Room ' + (roomDetail()?.roomNumber || '')"
        [subtitle]="'Hostels > ' + (roomDetail()?.hostelName || 'Hostel') + ' > Room ' + (roomDetail()?.roomNumber || '')"
        size="detail"
        (closed)="closeRoomModal()"
      >
        <div *ngIf="roomDetailLoading()">
          <div class="loading-bar">
            <div class="loading-bar-inner"></div>
          </div>
          <p class="loading-text">Loading room and bed details...</p>
        </div>

        <ng-container *ngIf="!roomDetailLoading() && roomDetail() as rd">
            <!-- Room Summary Strip -->
            <div class="room-summary-grid">
              <div class="summary-item">
                <span class="summary-label">Hostel</span>
                <span class="summary-value">{{ rd.hostelName || '—' }}</span>
              </div>
              <div class="summary-item">
                <span class="summary-label">Block</span>
                <span class="summary-value">{{ rd.block || '—' }}</span>
              </div>
              <div class="summary-item">
                <span class="summary-label">Floor</span>
                <span class="summary-value">{{ rd.floor !== null && rd.floor !== undefined ? 'Floor ' + rd.floor : '—' }}</span>
              </div>
              <div class="summary-item">
                <span class="summary-label">Capacity</span>
                <span class="summary-value">{{ rd.capacity }} Bed{{ rd.capacity === 1 ? '' : 's' }}</span>
              </div>
              <div class="summary-item">
                <span class="summary-label">Status</span>
                <span class="status-badge" [ngClass]="getRoomStatusClass(rd.status)">{{ rd.status }}</span>
              </div>
            </div>

            <!-- Beds List -->
            <h4 class="beds-heading">Beds in Room {{ rd.roomNumber }} ({{ rd.beds.length }})</h4>

            <div class="empty-beds" *ngIf="rd.beds.length === 0">
              No beds are configured for this room.
            </div>

            <div class="beds-list" *ngIf="rd.beds.length > 0">
              <div
                class="bed-card"
                *ngFor="let b of rd.beds"
                [class.bed-card--occupied]="!!b.occupant"
                [attr.role]="b.occupant ? 'button' : null"
                [attr.tabindex]="b.occupant ? 0 : null"
                (click)="b.occupant && openStudentModal(b)"
                (keydown.enter)="b.occupant && openStudentModal(b)"
              >
                <div class="bed-card__left">
                  <div class="bed-icon" [ngClass]="getBedIconClass(b.status)">
                    <mat-icon>bed</mat-icon>
                  </div>
                  <div>
                    <div class="bed-label">{{ b.bedLabel }}</div>
                    <span class="bed-status-badge" [ngClass]="getBedBadgeClass(b.status)">
                      {{ b.status }}
                    </span>
                  </div>
                </div>

                <div class="bed-card__right">
                  <ng-container *ngIf="b.occupant as occ; else vacantBedTpl">
                    <app-student-avatar
                      [studentId]="occ.studentId"
                      [name]="occ.name"
                      [hasPhoto]="occ.hasPhoto"
                      [photoVersion]="occ.photoVersion"
                      [size]="40"
                    ></app-student-avatar>
                    <div class="occupant-info">
                      <div class="occupant-name">
                        {{ occ.name }}
                        <span
                          *ngIf="$any(occ).isManual"
                          style="margin-left:6px; padding:1px 6px; border-radius:999px; font-size:0.68rem; font-weight:700; background:#fef3c7; color:#92400e;"
                        >Manual</span>
                      </div>
                      <div class="occupant-meta">
                        <span>{{ occ.rollNumber }}</span>
                        <span *ngIf="occ.department">• {{ occ.department }}</span>
                      </div>
                    </div>
                    <span class="view-student-link">
                      View Profile
                      <mat-icon>open_in_new</mat-icon>
                    </span>
                  </ng-container>
                  <ng-template #vacantBedTpl>
                    <div style="display:flex; align-items:center; justify-content:space-between; width:100%; gap:8px;">
                      <span class="vacant-label" *ngIf="b.status !== 'Maintenance'">Vacant</span>
                      <span class="maint-label" *ngIf="b.status === 'Maintenance'">Under Maintenance</span>
                      <button
                        *ngIf="b.status === 'Available'"
                        type="button"
                        (click)="$event.stopPropagation(); openAssignApplicantModal(b)"
                        style="padding:4px 10px; border-radius:6px; border:1px solid #015C3A; background:#fff; color:#015C3A; font-size:0.76rem; font-weight:700; cursor:pointer;"
                      >
                        Assign applicant
                      </button>
                    </div>
                  </ng-template>
                </div>
              </div>
            </div>
        </ng-container>

        <div modal-footer style="display:flex; gap:10px; justify-content:flex-end;">
          <button
            type="button"
            class="btn-edit-room-modal"
            *ngIf="roomDetail() as rd"
            (click)="openEditRoom(rd)"
          >
            <mat-icon>edit</mat-icon>
            Edit Room
          </button>
          <button type="button" class="btn-modal-close" (click)="closeRoomModal()">Close</button>
        </div>
      </app-modal-shell>

      <!-- ASSIGN APPLICANT TO VACANT BED MODAL -->
      <app-modal-shell
        *ngIf="assignBedTarget() as ab"
        [title]="'Assign Applicant to ' + ab.bedLabel"
        [subtitle]="(roomDetail()?.hostelName || '') + ' • Room ' + (roomDetail()?.roomNumber || '')"
        size="confirm"
        [closeOnBackdrop]="!assigningApplicant()"
        [closeOnEsc]="!assigningApplicant()"
        (closed)="assignBedTarget.set(null)"
      >
        <div style="display:flex; flex-direction:column; gap:10px;">
          <input
            type="text"
            [(ngModel)]="assignApplicantSearch"
            placeholder="Search eligible applicant by name, roll no, CNIC, district..."
            style="padding:8px 10px; border:1px solid #cbd5e1; border-radius:8px; font-size:0.88rem;"
          />
          <div *ngIf="loadingEligibleApplicants()" style="font-size:0.85rem; color:#64748b;">Loading eligible applicants...</div>
          <div *ngIf="!loadingEligibleApplicants() && filteredEligibleApplicants().length === 0" style="font-size:0.85rem; color:#64748b; padding:8px 0;">
            No eligible fee-verified applicants found for this hostel.
          </div>
          <div *ngIf="!loadingEligibleApplicants() && filteredEligibleApplicants().length > 0" style="max-height:200px; overflow-y:auto; border:1px solid #e2e8f0; border-radius:8px;">
            <label
              *ngFor="let a of filteredEligibleApplicants()"
              style="display:flex; align-items:center; gap:10px; padding:8px 10px; border-bottom:1px solid #f1f5f9; cursor:pointer; font-size:0.85rem;"
            >
              <input type="radio" name="pickedApplicant" [value]="a.applicationId" [ngModel]="pickedApplicationId()" (ngModelChange)="pickedApplicationId.set($event)" />
              <div style="flex:1;">
                <div style="font-weight:700; color:#0f172a;">{{ a.fullName }} <span style="color:#64748b; font-weight:500;">({{ a.rollNumber }})</span></div>
                <div style="font-size:0.78rem; color:#64748b;">{{ a.district }} &bull; {{ a.department }} &bull; CPN: {{ a.cpn ?? '—' }}</div>
              </div>
            </label>
          </div>
          <textarea
            rows="2"
            [(ngModel)]="assignBedReason"
            placeholder="Reason for manual assignment (required)..."
            style="padding:8px 10px; border:1px solid #cbd5e1; border-radius:8px; font-size:0.88rem; font-family:inherit;"
          ></textarea>
        </div>
        <div modal-footer style="display:flex; gap:10px; justify-content:flex-end;">
          <button type="button" class="btn-modal-close" (click)="assignBedTarget.set(null)" [disabled]="assigningApplicant()">Cancel</button>
          <button
            type="button"
            class="btn-edit-room-modal"
            (click)="confirmAssignApplicantToBed()"
            [disabled]="assigningApplicant() || !pickedApplicationId() || !assignBedReason.trim()"
          >
            {{ assigningApplicant() ? 'Assigning...' : 'Assign Applicant' }}
          </button>
        </div>
      </app-modal-shell>

      <!-- EDIT ROOM MODAL -->
      <app-modal-shell
        *ngIf="editRoomTarget() as ert"
        [title]="'Edit Room ' + ert.roomNumber"
        [subtitle]="ert.hostelName || 'Hostel'"
        size="confirm"
        [closeOnBackdrop]="!savingRoom()"
        [closeOnEsc]="!savingRoom()"
        (closed)="closeEditRoom()"
      >
        <div class="edit-field">
          <label for="editRoomNumber">Room Number</label>
          <input id="editRoomNumber" type="text" [(ngModel)]="editRoomForm.roomNumber" />
        </div>

        <div class="edit-field">
          <label for="editRoomCapacity">Bed Capacity (occupied: {{ ert.occupiedCount }})</label>
          <input id="editRoomCapacity" type="number" [min]="ert.occupiedCount || 1" [(ngModel)]="editRoomForm.capacity" />
        </div>

        <div class="edit-field">
          <label for="editRoomStatus">Room Status</label>
          <select id="editRoomStatus" [(ngModel)]="editRoomForm.status">
            <option value="Available">Available</option>
            <option value="Maintenance">Maintenance</option>
          </select>
        </div>

        <div class="edit-error-banner" *ngIf="editRoomError()">
          <mat-icon>error_outline</mat-icon>
          <span>{{ editRoomError() }}</span>
        </div>

        <div modal-footer style="display:flex; gap:10px; justify-content:flex-end; flex-wrap:wrap;">
          <button
            type="button"
            class="btn-delete-room"
            *ngIf="ert.occupiedCount === 0"
            [disabled]="savingRoom()"
            (click)="askDeleteRoom(ert)"
          >
            Remove Room
          </button>
          <button type="button" class="btn-modal-close" (click)="closeEditRoom()" [disabled]="savingRoom()">
            Cancel
          </button>
          <button type="button" class="btn-save-room" (click)="saveRoomEdit()" [disabled]="savingRoom()">
            {{ savingRoom() ? 'Saving...' : 'Save Changes' }}
          </button>
        </div>
      </app-modal-shell>

      <!-- DELETE ROOM CONFIRM MODAL -->
      <app-modal-shell
        *ngIf="deleteRoomTarget() as drt"
        [title]="'Remove Room ' + drt.roomNumber"
        size="confirm"
        [closeOnBackdrop]="!savingRoom()"
        [closeOnEsc]="!savingRoom()"
        (closed)="deleteRoomTarget.set(null)"
      >
        <p style="margin:0;">Are you sure you want to deactivate <strong>Room {{ drt.roomNumber }}</strong> in {{ drt.hostelName }}? Existing allocation history is preserved.</p>
        <div modal-footer style="display:flex; gap:10px; justify-content:flex-end;">
          <button type="button" class="btn-modal-close" (click)="deleteRoomTarget.set(null)" [disabled]="savingRoom()">Cancel</button>
          <button type="button" class="btn-delete-room" (click)="confirmDeleteRoom()" [disabled]="savingRoom()">
            {{ savingRoom() ? 'Removing...' : 'Confirm Remove' }}
          </button>
        </div>
      </app-modal-shell>
    </div>
  `,
  styles: [`
    .rooms-page { font-family: 'Inter', 'Segoe UI', sans-serif; }

    /* ── Header ── */
    .page-header {
      display: flex;
      justify-content: space-between;
      align-items: flex-start;
      gap: 1rem;
      flex-wrap: wrap;
      margin-bottom: 1.5rem;
    }
    .page-title { margin: 0; color: #013828; font-size: 1.5rem; font-weight: 700; }
    .page-subtitle { margin: 0.25rem 0 0; color: #013828; font-size: 0.88rem; }
    .summary-pill {
      display: inline-flex;
      align-items: center;
      gap: 0.45rem;
      background: linear-gradient(135deg, #013828, #015C3A);
      color: #D4AF37;
      padding: 0.5rem 1rem;
      border-radius: 999px;
      font-size: 0.85rem;
      font-weight: 700;
      box-shadow: 0 2px 8px rgba(1, 56, 40, 0.18);
    }
    .summary-pill mat-icon { font-size: 18px; width: 18px; height: 18px; }

    /* ── Loading Bar ── */
    .loading-bar { width: 100%; height: 3px; background: #e2e8f0; border-radius: 2px; overflow: hidden; margin-bottom: 1rem; }
    .loading-bar-inner { width: 40%; height: 100%; background: linear-gradient(90deg, #015C3A, #D4AF37); animation: loadSlide 1.2s ease-in-out infinite; }
    @keyframes loadSlide { 0% { transform: translateX(-100%); } 100% { transform: translateX(350%); } }

    /* ── Level 1: Hostel Cards ── */
    .hostels-grid {
      display: grid;
      grid-template-columns: repeat(auto-fill, minmax(300px, 1fr));
      gap: 1.25rem;
    }
    .hostel-card {
      background: #ffffff;
      border: 1px solid #e2e8f0;
      border-radius: 14px;
      padding: 1.25rem 1.35rem;
      box-shadow: 0 1px 3px rgba(0,0,0,0.06);
      cursor: pointer;
      transition: transform 0.2s ease, box-shadow 0.2s ease, border-color 0.2s ease;
      display: flex;
      flex-direction: column;
      gap: 1rem;
    }
    .hostel-card:hover {
      transform: translateY(-3px);
      box-shadow: 0 10px 24px rgba(1, 56, 40, 0.12);
      border-color: #015C3A;
    }
    .hostel-card:focus-visible { outline: 2px solid #D4AF37; outline-offset: 2px; }
    .hostel-card__top { display: flex; justify-content: space-between; align-items: flex-start; gap: 0.75rem; }
    .hostel-card__title-wrap { display: flex; flex-direction: column; gap: 0.4rem; }
    .hostel-card__name { margin: 0; font-size: 1.05rem; font-weight: 700; color: #013828; line-height: 1.3; }
    .hostel-card__arrow { color: #015C3A; flex-shrink: 0; }

    .gender-badge {
      display: inline-block;
      width: fit-content;
      padding: 0.18rem 0.65rem;
      border-radius: 20px;
      font-size: 0.75rem;
      font-weight: 700;
      background: #edf2f7;
      color: #4a5568;
    }
    .gender-male { background: #ebf8ff; color: #2b6cb0; }
    .gender-female { background: #fdf2f8; color: #be185d; }

    .hostel-stats {
      display: grid;
      grid-template-columns: repeat(4, 1fr);
      gap: 0.5rem;
    }
    .stat-box {
      background: #f7fafc;
      border: 1px solid #edf2f7;
      border-radius: 8px;
      padding: 0.5rem 0.4rem;
      text-align: center;
    }
    .stat-label { display: block; font-size: 0.7rem; color: #718096; font-weight: 600; text-transform: uppercase; }
    .stat-val { display: block; font-size: 1.05rem; font-weight: 700; color: #1a202c; margin-top: 0.1rem; }
    .stat-val.occupied { color: #b45309; }
    .stat-val.vacant { color: #015C3A; }

    .occupancy-bar-wrap { display: flex; flex-direction: column; gap: 0.35rem; }
    .occupancy-bar-meta { display: flex; justify-content: space-between; font-size: 0.78rem; font-weight: 600; color: #4a5568; }
    .occupancy-bar { height: 8px; background: #e2e8f0; border-radius: 999px; overflow: hidden; }
    .occupancy-bar__fill { height: 100%; background: linear-gradient(90deg, #015C3A, #D4AF37); border-radius: 999px; transition: width 0.3s ease; }

    /* ── Breadcrumb ── */
    .breadcrumb {
      display: flex;
      align-items: center;
      gap: 0.5rem;
      margin-bottom: 1rem;
      font-size: 0.9rem;
    }
    .breadcrumb-link {
      display: inline-flex;
      align-items: center;
      gap: 0.35rem;
      background: #ffffff;
      border: 1px solid #cbd5e0;
      border-radius: 8px;
      padding: 0.35rem 0.75rem;
      color: #015C3A;
      font-weight: 600;
      cursor: pointer;
      transition: all 0.15s ease;
    }
    .breadcrumb-link:hover { background: #f0faf4; border-color: #015C3A; }
    .breadcrumb-link mat-icon { font-size: 18px; width: 18px; height: 18px; }
    .breadcrumb-sep { color: #718096; font-weight: 700; }
    .breadcrumb-current { font-weight: 700; color: #013828; }

    /* ── Filter Card ── */
    .filter-card {
      background: #ffffff;
      border: 1px solid #e2e8f0;
      border-radius: 12px;
      padding: 1.1rem 1.25rem;
      box-shadow: 0 1px 3px rgba(0,0,0,0.06);
      margin-bottom: 1.25rem;
    }
    .filter-row {
      display: flex;
      gap: 1rem;
      flex-wrap: wrap;
      align-items: flex-end;
    }
    .filter-group { flex: 1; min-width: 150px; }
    .filter-group--search { flex: 1.4; min-width: 200px; }
    .filter-group label { display: block; font-size: 0.78rem; font-weight: 600; color: #2d3748; margin-bottom: 0.3rem; }
    .filter-group select,
    .filter-group input {
      width: 100%;
      padding: 0.55rem 0.8rem;
      border: 1.5px solid #cbd5e0;
      border-radius: 8px;
      font-size: 0.88rem;
      color: #1a202c;
      background: #f7fafc;
      box-sizing: border-box;
      font-family: inherit;
    }
    .filter-group select:focus,
    .filter-group input:focus {
      outline: none;
      border-color: #015C3A;
      background: #ffffff;
      box-shadow: 0 0 0 3px rgba(1, 92, 58, 0.12);
    }
    .search-input-wrap { position: relative; display: flex; align-items: center; }
    .search-input-wrap .search-icon { position: absolute; left: 10px; font-size: 18px; width: 18px; height: 18px; color: #718096; }
    .search-input-wrap input { padding-left: 2.1rem; }

    .live-counter-bar {
      display: flex;
      justify-content: space-between;
      align-items: center;
      flex-wrap: wrap;
      gap: 0.75rem;
      margin-top: 0.9rem;
      padding-top: 0.85rem;
      border-top: 1px solid #edf2f7;
      font-size: 0.84rem;
      color: #4a5568;
    }
    .counter-chip { font-weight: 700; }
    .chip-vacant { color: #166534; }
    .chip-partial { color: #b45309; }
    .chip-full { color: #b91c1c; }
    .chip-maint { color: #4a5568; }
    .btn-reset {
      background: #ffffff;
      border: 1px solid #cbd5e0;
      border-radius: 6px;
      padding: 0.3rem 0.75rem;
      font-size: 0.8rem;
      font-weight: 600;
      color: #015C3A;
      cursor: pointer;
    }
    .btn-reset:hover { border-color: #015C3A; background: #f0faf4; }

    /* ── Hostel Group & Table ── */
    .hostel-group { margin-bottom: 1.5rem; }
    .hostel-group__header {
      display: flex;
      align-items: center;
      gap: 0.5rem;
      font-weight: 700;
      color: #013828;
      font-size: 1rem;
      margin-bottom: 0.6rem;
    }
    .hostel-group__header mat-icon { color: #015C3A; font-size: 20px; width: 20px; height: 20px; }
    .group-count {
      margin-left: auto;
      font-size: 0.8rem;
      font-weight: 600;
      color: #4a5568;
      background: #edf2f7;
      padding: 0.15rem 0.6rem;
      border-radius: 12px;
    }

    .table-wrapper {
      background: #ffffff;
      border: 1px solid #e2e8f0;
      border-radius: 12px;
      overflow-x: auto;
      box-shadow: 0 1px 3px rgba(0,0,0,0.06);
    }
    .rooms-table { width: 100%; border-collapse: collapse; }
    .rooms-table thead tr { background: linear-gradient(135deg, #013828, #015C3A); }
    .rooms-table th {
      color: #ddd22eff;
      font-weight: 700;
      font-size: 0.84rem;
      text-align: left;
      padding: 0.85rem 1rem;
      border-bottom: 2px solid #b7d8c4;
      white-space: nowrap;
    }
    .rooms-table td {
      padding: 0.8rem 1rem;
      font-size: 0.88rem;
      color: #2d3748;
      border-bottom: 1px solid #edf2f7;
    }
    .room-row { cursor: pointer; transition: background 0.15s ease; }
    .room-row:hover { background: #f0faf4; }
    .room-row:last-child td { border-bottom: none; }
    .hostel-name-cell { font-weight: 600; color: #013828; }
    .room-number-badge { font-weight: 700; color: #1a202c; }

    .status-badge {
      display: inline-block;
      padding: 0.24rem 0.75rem;
      border-radius: 20px;
      font-size: 0.78rem;
      font-weight: 700;
      white-space: nowrap;
    }
    .badge-vacant { background: #dcfce7; color: #166534; }
    .badge-partial { background: #fef3c7; color: #b45309; }
    .badge-full { background: #fee2e2; color: #b91c1c; }
    .badge-maintenance { background: #e2e8f0; color: #475569; }

    .btn-inspect {
      display: inline-flex;
      align-items: center;
      gap: 0.35rem;
      padding: 0.35rem 0.75rem;
      border-radius: 8px;
      border: 1px solid #cbd5e0;
      background: #ffffff;
      color: #015C3A;
      font-size: 0.8rem;
      font-weight: 600;
      cursor: pointer;
    }
    .btn-inspect:hover { background: #015C3A; color: #ffffff; border-color: #015C3A; }
    .btn-inspect mat-icon { font-size: 16px; width: 16px; height: 16px; }

    /* ── Empty State ── */
    .empty-state { text-align: center; padding: 3rem 1rem; background: #ffffff; border: 2px dashed #cbd5e0; border-radius: 12px; }
    .empty-icon { font-size: 52px; width: 52px; height: 52px; color: #a0aec0; margin-bottom: 0.5rem; }
    .empty-state h3 { margin: 0.4rem 0 0.25rem; color: #2d3748; font-weight: 600; }
    .empty-state p { margin: 0; color: #718096; font-size: 0.9rem; }

    /* ── Level 3 Modal ── */
    .modal-backdrop {
      position: fixed;
      inset: 0;
      background: rgba(1, 30, 20, 0.55);
      backdrop-filter: blur(3px);
      display: flex;
      align-items: center;
      justify-content: center;
      padding: 1rem;
      z-index: 1200;
    }
    .room-modal {
      background: #ffffff;
      border-radius: 14px;
      width: 100%;
      max-width: 680px;
      max-height: 88vh;
      display: flex;
      flex-direction: column;
      overflow: hidden;
      box-shadow: 0 20px 50px rgba(0, 0, 0, 0.28);
    }
    .room-modal__header {
      background: linear-gradient(135deg, #013828 0%, #015C3A 70%, #017A4A 100%);
      color: #ffffff;
      padding: 1.1rem 1.4rem;
      display: flex;
      justify-content: space-between;
      align-items: center;
      gap: 1rem;
    }
    .room-modal__breadcrumb {
      display: flex;
      align-items: center;
      flex-wrap: wrap;
      gap: 0.4rem;
      font-size: 0.92rem;
    }
    .room-modal__breadcrumb strong { color: #D4AF37; }
    .modal-close-x {
      background: rgba(255,255,255,0.14);
      border: none;
      color: #ffffff;
      width: 34px;
      height: 34px;
      border-radius: 8px;
      display: inline-flex;
      align-items: center;
      justify-content: center;
      cursor: pointer;
    }
    .modal-close-x:hover { background: rgba(255,255,255,0.25); }

    .room-modal__body { padding: 1.25rem 1.4rem; overflow-y: auto; }
    .loading-text { text-align: center; color: #718096; font-size: 0.9rem; }

    .room-summary-grid {
      display: grid;
      grid-template-columns: repeat(auto-fit, minmax(110px, 1fr));
      gap: 0.75rem;
      background: #f7fafc;
      border: 1px solid #e2e8f0;
      border-radius: 10px;
      padding: 0.9rem 1rem;
      margin-bottom: 1.25rem;
    }
    .summary-label { display: block; font-size: 0.72rem; font-weight: 600; color: #718096; text-transform: uppercase; margin-bottom: 0.2rem; }
    .summary-value { font-size: 0.92rem; font-weight: 700; color: #1a202c; }

    .beds-heading { margin: 0 0 0.75rem; font-size: 0.95rem; font-weight: 700; color: #013828; }
    .empty-beds { padding: 1.5rem; text-align: center; color: #718096; background: #f7fafc; border-radius: 8px; }
    .beds-list { display: flex; flex-direction: column; gap: 0.65rem; }

    .bed-card {
      display: flex;
      justify-content: space-between;
      align-items: center;
      gap: 1rem;
      flex-wrap: wrap;
      padding: 0.85rem 1rem;
      border: 1px solid #e2e8f0;
      border-radius: 10px;
      background: #ffffff;
    }
    .bed-card--occupied {
      cursor: pointer;
      border-color: #b7d8c4;
      background: #f8fcfa;
      transition: all 0.18s ease;
    }
    .bed-card--occupied:hover {
      border-color: #015C3A;
      background: #eef8f2;
      box-shadow: 0 4px 12px rgba(1, 92, 58, 0.12);
    }
    .bed-card__left { display: flex; align-items: center; gap: 0.75rem; }
    .bed-icon {
      width: 38px;
      height: 38px;
      border-radius: 10px;
      display: flex;
      align-items: center;
      justify-content: center;
    }
    .bed-icon.icon-avail { background: #dcfce7; color: #166534; }
    .bed-icon.icon-occ { background: #fef3c7; color: #b45309; }
    .bed-icon.icon-maint { background: #e2e8f0; color: #475569; }
    .bed-label { font-weight: 700; color: #1a202c; font-size: 0.92rem; }
    .bed-status-badge {
      display: inline-block;
      margin-top: 0.15rem;
      padding: 0.12rem 0.55rem;
      border-radius: 12px;
      font-size: 0.72rem;
      font-weight: 700;
    }
    .bed-avail { background: #dcfce7; color: #166534; }
    .bed-occ { background: #fee2e2; color: #b91c1c; }
    .bed-res { background: #fef3c7; color: #b45309; }
    .bed-maint { background: #e2e8f0; color: #475569; }

    .bed-card__right { display: flex; align-items: center; gap: 0.85rem; margin-left: auto; }
    .occupant-info { text-align: right; }
    .occupant-name { font-weight: 700; color: #013828; font-size: 0.92rem; }
    .occupant-meta { font-size: 0.78rem; color: #4a5568; }
    .view-student-link {
      display: inline-flex;
      align-items: center;
      gap: 0.25rem;
      font-size: 0.78rem;
      font-weight: 700;
      color: #015C3A;
      background: #e8f5ef;
      padding: 0.3rem 0.65rem;
      border-radius: 8px;
    }
    .view-student-link mat-icon { font-size: 15px; width: 15px; height: 15px; }
    .vacant-label { font-weight: 700; color: #166534; background: #dcfce7; padding: 0.25rem 0.75rem; border-radius: 999px; font-size: 0.8rem; }
    .maint-label { font-weight: 600; color: #475569; font-size: 0.82rem; }

    .room-modal__footer {
      display: flex;
      justify-content: flex-end;
      padding: 0.85rem 1.4rem;
      border-top: 1px solid #e2e8f0;
      background: #f7fafc;
    }
    .btn-modal-close {
      padding: 0.55rem 1.35rem;
      border: 1.5px solid #015C3A;
      border-radius: 8px;
      background: #ffffff;
      color: #015C3A;
      font-weight: 700;
      cursor: pointer;
    }
    .btn-modal-close:hover { background: #015C3A; color: #ffffff; }
    .action-row-btns { display: flex; align-items: center; gap: 0.45rem; }
    .btn-edit-room {
      display: inline-flex; align-items: center; justify-content: center;
      width: 32px; height: 32px; border-radius: 8px; border: 1px solid #cbd5e0;
      background: #fff; color: #2b6cb0; cursor: pointer;
    }
    .btn-edit-room:hover { background: #ebf8ff; border-color: #2b6cb0; }
    .btn-edit-room mat-icon { font-size: 16px; width: 16px; height: 16px; }
    .btn-edit-room-modal {
      display: inline-flex; align-items: center; gap: 0.35rem; margin-right: auto;
      padding: 0.55rem 1.1rem; border: none; border-radius: 8px;
      background: #015C3A; color: #fff; font-weight: 700; cursor: pointer;
    }
    .btn-edit-room-modal mat-icon { font-size: 17px; width: 17px; height: 17px; }
    .edit-room-modal {
      background: #fff; border-radius: 14px; width: 100%; max-width: 460px;
      overflow: hidden; box-shadow: 0 20px 50px rgba(0,0,0,0.28);
    }
    .edit-field { margin-bottom: 1rem; }
    .edit-field label { display: block; font-size: 0.82rem; font-weight: 600; color: #2d3748; margin-bottom: 0.35rem; }
    .edit-field input, .edit-field select {
      width: 100%; padding: 0.6rem 0.85rem; border: 1.5px solid #cbd5e0; border-radius: 8px;
      font-size: 0.9rem; box-sizing: border-box;
    }
    .edit-field input:focus, .edit-field select:focus { outline: none; border-color: #015C3A; }
    .edit-error-banner {
      display: flex; align-items: center; gap: 0.5rem; padding: 0.65rem 0.85rem;
      background: #fff5f5; border: 1px solid #feb2b2; border-radius: 8px; color: #9b2c2c; font-size: 0.85rem; font-weight: 600;
    }
    .btn-save-room {
      padding: 0.55rem 1.25rem; border: none; border-radius: 8px;
      background: linear-gradient(135deg, #013828, #015C3A); color: #fff; font-weight: 700; cursor: pointer;
    }
    .btn-save-room:disabled, .btn-delete-room:disabled { opacity: 0.6; cursor: not-allowed; }
    .btn-delete-room {
      margin-right: auto; padding: 0.55rem 1rem; border: none; border-radius: 8px;
      background: #c53030; color: #fff; font-weight: 700; cursor: pointer;
    }
    .room-modal__footer { gap: 0.6rem; }
  `],
})
export class RoomListComponent implements OnInit {
  private admin = inject(AdminService);
  private route = inject(ActivatedRoute);
  private router = inject(Router);
  private dialog = inject(MatDialog);
  private snack = inject(ToastService);

  level = signal<1 | 2>(1);
  loading = signal(false);

  hostels = signal<RoomHostelSummaryDto[]>([]);
  selectedHostel = signal<RoomHostelSummaryDto | null>(null);
  rooms = signal<RoomOverviewDto[]>([]);

  statusFilter = signal<string>('all');
  blockFilter = signal<string>('all');
  floorFilter = signal<string>('all');
  searchTerm = signal<string>('');

  roomDetailOpen = signal(false);
  roomDetailLoading = signal(false);
  roomDetail = signal<RoomDetailDto | null>(null);

  editRoomTarget = signal<RoomOverviewDto | null>(null);
  deleteRoomTarget = signal<RoomOverviewDto | null>(null);
  savingRoom = signal(false);
  editRoomError = signal<string | null>(null);
  editRoomForm: { roomNumber: string; capacity: number; status: 'Available' | 'Maintenance' } = {
    roomNumber: '',
    capacity: 1,
    status: 'Available',
  };

  totalVacantBeds = computed(() =>
    this.hostels().reduce((sum, h) => sum + (h.vacantBeds || 0), 0)
  );

  availableBlocks = computed(() => {
    const set = new Set<string>();
    for (const r of this.rooms()) {
      if (r.block) set.add(r.block);
    }
    return Array.from(set).sort();
  });

  availableFloors = computed(() => {
    const set = new Set<number>();
    for (const r of this.rooms()) {
      if (r.floor !== null && r.floor !== undefined) set.add(r.floor);
    }
    return Array.from(set).sort((a, b) => a - b);
  });

  filteredRooms = computed(() => {
    let list = this.rooms();
    const st = this.statusFilter().toLowerCase();
    if (st && st !== 'all') {
      const map: Record<string, RoomStatus> = {
        vacant: 'Vacant',
        partial: 'Partial',
        full: 'Full',
        maintenance: 'Maintenance',
      };
      const wanted = map[st];
      if (wanted) list = list.filter((r) => r.status === wanted);
    }
    const blk = this.blockFilter();
    if (blk !== 'all') list = list.filter((r) => r.block === blk);

    const flr = this.floorFilter();
    if (flr !== 'all') list = list.filter((r) => String(r.floor) === flr);

    const q = this.searchTerm().trim().toLowerCase();
    if (q) list = list.filter((r) => String(r.roomNumber || '').toLowerCase().includes(q));

    return list;
  });

  statusCounts = computed(() => {
    const list = this.filteredRooms();
    return {
      vacant: list.filter((r) => r.status === 'Vacant').length,
      partial: list.filter((r) => r.status === 'Partial').length,
      full: list.filter((r) => r.status === 'Full').length,
      maintenance: list.filter((r) => r.status === 'Maintenance').length,
    };
  });

  groupedRooms = computed<HostelRoomGroup[]>(() => {
    const list = this.filteredRooms();
    if (this.selectedHostel()) {
      return [
        {
          hostelId: this.selectedHostel()!.hostelId,
          hostelName: this.selectedHostel()!.name,
          rooms: list,
        },
      ];
    }
    const map = new Map<string, HostelRoomGroup>();
    for (const r of list) {
      const key = `${r.hostelId ?? 'none'}::${r.hostelName}`;
      if (!map.has(key)) {
        map.set(key, { hostelId: r.hostelId, hostelName: r.hostelName, rooms: [] });
      }
      map.get(key)!.rooms.push(r);
    }
    return Array.from(map.values()).sort((a, b) =>
      a.hostelName.localeCompare(b.hostelName)
    );
  });

  ngOnInit() {
    this.loadHostels();
    this.route.queryParams.subscribe((params) => {
      const filter = (params['filter'] || '').toLowerCase().trim();
      if (filter === 'vacant') {
        this.selectedHostel.set(null);
        this.statusFilter.set('vacant');
        this.blockFilter.set('all');
        this.floorFilter.set('all');
        this.searchTerm.set('');
        this.level.set(2);
        this.loadRooms(null);
      }
    });
  }

  loadHostels() {
    this.loading.set(true);
    this.admin.getRoomHostelSummary().subscribe({
      next: (rows) => {
        this.hostels.set(rows || []);
        this.loading.set(false);
      },
      error: () => {
        this.hostels.set([]);
        this.loading.set(false);
      },
    });
  }

  selectHostel(hostel: RoomHostelSummaryDto) {
    this.selectedHostel.set(hostel);
    this.statusFilter.set('all');
    this.blockFilter.set('all');
    this.floorFilter.set('all');
    this.searchTerm.set('');
    this.level.set(2);
    this.loadRooms(hostel.hostelId);
  }

  goToHostels() {
    this.level.set(1);
    this.selectedHostel.set(null);
    this.rooms.set([]);
    this.statusFilter.set('all');
    this.router.navigate(['/admin/rooms']);
  }

  loadRooms(hostelId: number | null) {
    this.loading.set(true);
    this.admin.getRoomsOverview({ hostelId }).subscribe({
      next: (rows) => {
        this.rooms.set(rows || []);
        this.loading.set(false);
      },
      error: () => {
        this.rooms.set([]);
        this.loading.set(false);
      },
    });
  }

  onStatusFilterChange(event: Event) {
    this.statusFilter.set((event.target as HTMLSelectElement).value);
  }
  onBlockFilterChange(event: Event) {
    this.blockFilter.set((event.target as HTMLSelectElement).value);
  }
  onFloorFilterChange(event: Event) {
    this.floorFilter.set((event.target as HTMLSelectElement).value);
  }
  onSearchInput(event: Event) {
    this.searchTerm.set((event.target as HTMLInputElement).value);
  }

  hasActiveFilters(): boolean {
    return (
      this.statusFilter() !== 'all' ||
      this.blockFilter() !== 'all' ||
      this.floorFilter() !== 'all' ||
      this.searchTerm().trim().length > 0
    );
  }

  resetFilters() {
    this.statusFilter.set('all');
    this.blockFilter.set('all');
    this.floorFilter.set('all');
    this.searchTerm.set('');
  }

  openRoom(room: RoomOverviewDto) {
    this.roomDetailOpen.set(true);
    this.roomDetailLoading.set(true);
    this.roomDetail.set(null);
    this.admin.getRoomDetail(room.roomId).subscribe({
      next: (detail) => {
        this.roomDetail.set(detail);
        this.roomDetailLoading.set(false);
      },
      error: () => {
        this.roomDetailLoading.set(false);
      },
    });
  }

  closeRoomModal() {
    this.roomDetailOpen.set(false);
    this.roomDetail.set(null);
  }

  openEditRoom(room: RoomOverviewDto) {
    this.editRoomError.set(null);
    this.editRoomTarget.set(room);
    this.editRoomForm = {
      roomNumber: room.roomNumber,
      capacity: room.capacity || 1,
      status: room.status === 'Maintenance' ? 'Maintenance' : 'Available',
    };
  }

  closeEditRoom() {
    this.editRoomTarget.set(null);
    this.editRoomError.set(null);
  }

  saveRoomEdit() {
    const target = this.editRoomTarget();
    if (!target) return;
    if (!this.editRoomForm.roomNumber.trim()) {
      this.editRoomError.set('Room number is required.');
      return;
    }
    this.savingRoom.set(true);
    this.editRoomError.set(null);
    this.admin
      .updateRoomById(target.roomId, {
        roomNumber: this.editRoomForm.roomNumber.trim(),
        capacity: Number(this.editRoomForm.capacity),
        status: this.editRoomForm.status,
      })
      .pipe(finalize(() => this.savingRoom.set(false)))
      .subscribe({
        next: (updated) => {
          this.snack.success('Room updated successfully');
          this.closeEditRoom();
          if (this.roomDetailOpen() && this.roomDetail()?.roomId === target.roomId) {
            this.roomDetail.set(updated);
          }
          this.loadHostels();
          this.loadRooms(this.selectedHostel()?.hostelId ?? null);
        },
        error: (err) => {
          const msg = err?.error?.message || 'Failed to update room.';
          this.editRoomError.set(msg);
          this.snack.error(msg);
        },
      });
  }

  askDeleteRoom(room: RoomOverviewDto) {
    this.deleteRoomTarget.set(room);
  }

  confirmDeleteRoom() {
    const target = this.deleteRoomTarget();
    if (!target) return;
    this.savingRoom.set(true);
    this.admin
      .deleteRoomById(target.roomId)
      .pipe(finalize(() => this.savingRoom.set(false)))
      .subscribe({
        next: () => {
          this.snack.success('Room deactivated successfully');
          this.deleteRoomTarget.set(null);
          this.closeEditRoom();
          if (this.roomDetailOpen() && this.roomDetail()?.roomId === target.roomId) {
            this.closeRoomModal();
          }
          this.loadHostels();
          this.loadRooms(this.selectedHostel()?.hostelId ?? null);
        },
        error: (err) => {
          const msg = err?.error?.message || 'Failed to remove room.';
          this.snack.error(msg);
        },
      });
  }

  openStudentModal(bed: BedDetailDto) {
    if (!bed.occupant) return;
    this.dialog.open(StudentDetailsDialogComponent, {
      width: 'min(920px, 94vw)',
      maxHeight: '90vh',
      panelClass: 'sd-shell-dialog',
      data: {
        studentId: bed.occupant.studentId,
      },
    });
  }

  assignBedTarget = signal<BedDetailDto | null>(null);
  eligibleApplicants = signal<any[]>([]);
  loadingEligibleApplicants = signal(false);
  assigningApplicant = signal(false);
  pickedApplicationId = signal<number | null>(null);
  assignApplicantSearch = '';
  assignBedReason = '';

  filteredEligibleApplicants(): any[] {
    const q = this.assignApplicantSearch.trim().toLowerCase();
    const list = this.eligibleApplicants();
    if (!q) return list;
    return list.filter(
      (a) =>
        (a.fullName || '').toLowerCase().includes(q) ||
        (a.rollNumber || '').toLowerCase().includes(q) ||
        (a.cnic || '').toLowerCase().includes(q) ||
        (a.district || '').toLowerCase().includes(q)
    );
  }

  openAssignApplicantModal(bed: BedDetailDto) {
    this.assignBedTarget.set(bed);
    this.pickedApplicationId.set(null);
    this.assignApplicantSearch = '';
    this.assignBedReason = '';
    this.loadingEligibleApplicants.set(true);
    this.admin
      .getEligibleApplicantsForBed(bed.bedId)
      .pipe(finalize(() => this.loadingEligibleApplicants.set(false)))
      .subscribe({
        next: (res) => this.eligibleApplicants.set(res?.applicants || []),
        error: (err) => this.snack.error(err?.error?.message || 'Failed to load eligible applicants.'),
      });
  }

  confirmAssignApplicantToBed() {
    const bed = this.assignBedTarget();
    const appId = this.pickedApplicationId();
    if (!bed || !appId || !this.assignBedReason.trim()) return;
    this.assigningApplicant.set(true);
    this.admin
      .assignRoomManually(appId, { bedId: bed.bedId, reason: this.assignBedReason.trim() })
      .pipe(finalize(() => this.assigningApplicant.set(false)))
      .subscribe({
        next: (res) => {
          this.assignBedTarget.set(null);
          this.snack.success(res?.message || 'Applicant assigned to bed.');
          const roomId = this.roomDetail()?.roomId;
          if (roomId) {
            this.admin.getRoomDetail(roomId).subscribe({
              next: (rd) => this.roomDetail.set(rd),
              error: () => {},
            });
          }
          this.loadHostels();
          this.loadRooms(this.selectedHostel()?.hostelId ?? null);
        },
        error: (err) => this.snack.error(err?.error?.message || 'Failed to assign applicant.'),
      });
  }

  getOccupancyPercent(h: RoomHostelSummaryDto): number {
    if (!h.totalBeds) return 0;
    return Math.round((h.occupiedBeds / h.totalBeds) * 100);
  }

  getRoomStatusClass(status: RoomStatus): string {
    switch (status) {
      case 'Vacant': return 'badge-vacant';
      case 'Partial': return 'badge-partial';
      case 'Full': return 'badge-full';
      case 'Maintenance': return 'badge-maintenance';
    }
  }

  getBedBadgeClass(status: BedDetailDto['status']): string {
    switch (status) {
      case 'Available': return 'bed-avail';
      case 'Occupied': return 'bed-occ';
      case 'Reserved': return 'bed-res';
      case 'Maintenance': return 'bed-maint';
    }
  }

  getBedIconClass(status: BedDetailDto['status']): string {
    if (status === 'Available') return 'icon-avail';
    if (status === 'Maintenance') return 'icon-maint';
    return 'icon-occ';
  }
}
