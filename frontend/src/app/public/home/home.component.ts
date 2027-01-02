import { Component, inject, OnInit, OnDestroy, ElementRef, ViewChild, ChangeDetectorRef, signal } from '@angular/core';
import { CommonModule } from '@angular/common';
import { RouterModule } from '@angular/router';
import { DomSanitizer, SafeHtml } from '@angular/platform-browser';
import { PublicService } from '../public.service';
import { PublicMeritService } from '../public-merit.service';
import { HostelSummary, NewsBarItemDto } from '../public.model';
import { AllocationStateService } from '../../core/allocation-state.service';

export interface HeroSlide {
  id: number;
  theme: string;
  header: string;
  subheader: string;
  primaryButtonLabel?: string | null;
  secondaryButtonLabel?: string | null;
}

export interface InfoSlide {
  id: number;
  image: string;
  image800: string;
  title: string;
  subtitle: string;
  bullets: { label: string; desc: string }[];
}

@Component({
  selector: 'app-public-home',
  standalone: true,
  imports: [CommonModule, RouterModule],
  templateUrl: './home.component.html',
  styles: [`
    /* Hero Section */
    .hero {
      background: linear-gradient(135deg, rgba(1, 56, 40, 0.88) 0%, rgba(1, 92, 58, 0.82) 60%, rgba(1, 122, 74, 0.85) 100%),
                  url('/images/login-bg.jpg') center/cover no-repeat;
      color: white;
      padding: 5.5rem 1.5rem 4.5rem 1.5rem;
      text-align: center;
      border-bottom: 1px solid rgba(255, 255, 255, 0.1);
      position: relative;
      overflow: hidden;
    }

    /* Side Navigation Arrows matching the Deep Sindh Green / Warm Gold Theme */
    .hero-nav-arrow {
      position: absolute;
      top: 50%;
      transform: translateY(-50%);
      width: 44px;
      height: 44px;
      border-radius: 50%;
      background: #FFFFFF;
      border: 2px solid var(--color-secondary);
      color: #015C3A;
      display: inline-flex;
      align-items: center;
      justify-content: center;
      cursor: pointer;
      z-index: 30;
      transition: all 200ms ease;
      box-shadow: 0 4px 15px rgba(0, 0, 0, 0.35);
      outline: none;
      padding: 0;
    }

    .hero-nav-arrow:hover {
      background: var(--color-secondary);
      color: #013828;
      transform: translateY(-50%) scale(1.08);
      box-shadow: 0 0 15px rgba(212, 175, 55, 0.5);
    }

    .hero-nav-arrow:focus-visible {
      outline: 3px solid var(--color-secondary);
      outline-offset: 3px;
      background: var(--color-secondary);
      color: #013828;
    }

    .hero-nav-arrow.left { left: 1.5rem; }
    .hero-nav-arrow.right { right: 1.5rem; }

    @media (max-width: 1024px) {
      .hero-nav-arrow.left { left: 1rem; }
      .hero-nav-arrow.right { right: 1rem; }
    }

    @media (max-width: 640px) {
      .hero-nav-arrow { width: 44px; height: 44px; }
      .hero-nav-arrow.left { left: 0.5rem; }
      .hero-nav-arrow.right { right: 0.5rem; }
    }

    /* Bounding Box Wrapper for Zero Layout Shift */
    .hero-slider-wrapper {
      display: grid;
      grid-template-columns: 1fr;
      align-items: center;
      max-width: 900px;
      margin: 0 auto 2rem auto;
      min-height: 180px; /* Dedicated bounding box */
    }

    .hero-slide {
      grid-area: 1 / 1;
      opacity: 0;
      transform: translateY(8px);
      transition: opacity 450ms ease-out, transform 450ms ease-out, visibility 450ms ease-out;
      pointer-events: none;
      visibility: hidden;
    }

    .hero-slide.active {
      opacity: 1;
      transform: translateY(0);
      pointer-events: auto;
      visibility: visible;
    }

    .hero-header {
      color: #FFFFFF;
      font-size: 3rem;
      font-weight: 800;
      letter-spacing: -0.025em;
      line-height: 1.15;
      margin-bottom: 1rem;
    }

    .hero-subheader {
      color: rgba(255, 255, 255, 0.9);
      font-size: 1.2rem;
      font-weight: 400;
      line-height: 1.7;
      max-width: 750px;
      margin: 0 auto;
    }

    @media (max-width: 768px) {
      .hero-header { font-size: 2rem; }
      .hero-subheader { font-size: 1rem; }
      .hero-slider-wrapper { min-height: 220px; }
    }

    /* Slide Indicators / Dots */
    .dots-container {
      display: flex;
      justify-content: center;
      align-items: center;
      gap: 0.5rem;
      margin-bottom: 2.25rem;
    }

    .dot {
      background: rgba(255, 255, 255, 0.25);
      width: 8px;
      height: 6px;
      border-radius: 9999px;
      border: none;
      cursor: pointer;
      padding: 0;
      transition: all 300ms ease;
    }

    .dot:hover {
      background: rgba(255, 255, 255, 0.5);
    }

    .dot.active {
      background: var(--color-secondary);
      width: 32px;
      height: 6px;
      border-radius: 9999px;
    }

    /* Persistent Static Call-To-Action (CTA) Buttons */
    .hero-btn-group {
      display: flex;
      gap: 1.25rem;
      justify-content: center;
      flex-wrap: wrap;
    }

    .btn-cta-teal {
      border: 2px solid var(--color-secondary);
      color: var(--color-secondary);
      background: transparent;
      border-radius: var(--radius-btn);
      padding: 0.75rem 1.75rem;
      font-weight: 700;
      font-size: 1.05rem;
      text-decoration: none;
      display: inline-flex;
      align-items: center;
      justify-content: center;
      cursor: pointer;
      transition: all 0.2s ease;
    }

    .btn-cta-teal:hover {
      background: var(--color-secondary);
      color: #013828;
      transform: translateY(-2px);
      box-shadow: var(--shadow-sm);
    }

    /* Announcements Ticker */
    .ticker-wrap:hover .ticker { animation-play-state: paused; }
    .ticker-link { color: #015C3A; font-weight: 700; text-decoration: underline; }
    .card--clickable { position: relative; cursor: pointer; transition: transform 0.2s ease, box-shadow 0.2s ease; }
    .card--clickable:hover { transform: translateY(-4px); box-shadow: 0 12px 26px rgba(1, 56, 40, 0.14); }
    .card--clickable:focus-within { outline: 2.5px solid #015C3A; outline-offset: 2px; }
    .card-stretched-link { color: inherit; text-decoration: none; }
    .card-stretched-link::after { content: ''; position: absolute; inset: 0; z-index: 1; }
    .ticker-wrap {
      background: #FFFFFF;
      border-bottom: 1px solid var(--color-border);
      padding: 0.75rem 0;
      overflow: hidden;
      white-space: nowrap;
      box-shadow: var(--shadow-sm);
    }
    .ticker {
      display: flex;
      align-items: center;
      width: max-content;
      will-change: transform;
      animation: tickerMarquee 30s linear infinite;
    }
    .ticker-wrap:hover .ticker,
    .ticker-wrap:focus-within .ticker {
      animation-play-state: paused;
    }
    .ticker-half {
      display: inline-flex;
      align-items: center;
      flex-shrink: 0;
    }
    .ticker-item {
      display: inline-flex;
      align-items: center;
      color: #DC2626;
      font-weight: 700;
      white-space: nowrap;
    }
    .ticker-sep {
      display: inline-flex;
      align-items: center;
      justify-content: center;
      margin: 0 40px;
      flex-shrink: 0;
    }
    .ticker-static {
      display: flex;
      align-items: center;
      justify-content: center;
      padding: 0 1rem;
      color: #DC2626;
      font-weight: 700;
      white-space: normal;
      text-align: center;
    }
    .ticker-link {
      color: inherit;
      text-decoration: underline;
      text-underline-offset: 2px;
    }
    .ticker-link:hover,
    .ticker-link:focus-visible {
      color: #015C3A;
    }
    @keyframes tickerMarquee {
      0% { transform: translate3d(0, 0, 0); }
      100% { transform: translate3d(-50%, 0, 0); }
    }
    @media (prefers-reduced-motion: reduce) {
      .ticker { animation: none !important; }
    }

    /* Info Banner Section with Right-Side Dissolving Study Hall Slider */
    .info-banner {
      background-color: #014830;
      position: relative;
      overflow: hidden;
      border-bottom: 1px solid rgba(255, 255, 255, 0.1);
      border-top: 1px solid rgba(194, 191, 18, 0.5);

      min-height: 480px;
      display: flex;
      align-items: center;
    }

    .info-banner-container {
      max-width: 1280px;
      margin: 0 auto;
      padding: 4rem 1.5rem;
      width: 100%;
      display: flex;
      align-items: center;
      position: relative;
      z-index: 10;
    }

    .info-banner-left {
      max-width: 580px;
      text-align: left;
      z-index: 10;
    }

    .info-title {
      font-size: 2.3rem;
      font-weight: 800;
      color: #FFFFFF;
      letter-spacing: -0.02em;
      margin-bottom: 0.85rem;
      line-height: 1.2;
    }

    .info-subtitle {
      color: rgba(255, 255, 255, 0.9);
      font-size: 1.05rem;
      line-height: 1.65;
      margin-bottom: 2rem;
      font-weight: 400;
    }

    .info-bullets {
      display: flex;
      flex-direction: column;
      gap: 1.15rem;
    }

    .info-bullet-item {
      display: flex;
      align-items: flex-start;
      gap: 0.85rem;
    }

    .info-bullet-icon {
      color: var(--color-secondary);
      font-size: 1.15rem;
      font-weight: 900;
      flex-shrink: 0;
      margin-top: 1px;
      line-height: 1.3;
    }

    .info-bullet-text {
      display: flex;
      flex-direction: column;
    }

    .info-bullet-label {
      font-weight: 700;
      color: #FFFFFF;
      font-size: 1rem;
      margin-bottom: 0.15rem;
    }

    .info-bullet-desc {
      color: rgba(255, 255, 255, 0.85);
      font-size: 0.9rem;
      line-height: 1.4;
    }

    /* Right-side dissolving image slider */
    .info-banner-right-slider {
      position: absolute;
      top: 0;
      right: 0;
      width: 60%;
      height: 100%;
      z-index: 1;
      pointer-events: none;
      overflow: hidden;
      background: linear-gradient(135deg, #013828 0%, #015C3A 60%, #0f4c3a 100%);
    }

    .info-slide-img {
      position: absolute;
      top: 0;
      right: 0;
      width: 100%;
      height: 100%;
      object-fit: cover;
      opacity: 0;
      transition: opacity 1000ms ease-in-out;
    }

    .info-slide-img.active {
      opacity: 0.85;
    }

    /* Center transition dissolve gradient overlay */
    .info-dissolve-overlay {
      position: absolute;
      top: 0;
      left: 0;
      width: 100%;
      height: 100%;
      background: 
        linear-gradient(to right, #014830 0%, #014830 15%, rgba(1, 56, 40, 0.85) 35%, rgba(1, 56, 40, 0.4) 65%, transparent 100%),
        linear-gradient(to bottom, #013828 0%, transparent 15%, transparent 85%, #013828 100%);
      z-index: 2;
    }

    @media (max-width: 900px) {
      .info-banner-right-slider {
        width: 100%;
        opacity: 0.35;
      }
      .info-title { font-size: 1.85rem; }
      .info-banner-left { max-width: 100%; }
      .info-banner-container { padding: 3rem 1.25rem; }
    }

    /* Minimal Navigating Arrows & Dots for Info Banner */
    .info-nav-arrow {
      position: absolute;
      top: 50%;
      transform: translateY(-50%);
      width: 44px;
      height: 44px;
      border-radius: 50%;
      background: #FFFFFF;
      border: 2px solid var(--color-secondary);
      color: #015C3A;
      display: inline-flex;
      align-items: center;
      justify-content: center;
      cursor: pointer;
      z-index: 30;
      transition: all 200ms ease;
      box-shadow: 0 4px 15px rgba(0, 0, 0, 0.35);
      outline: none;
      padding: 0;
    }

    .info-nav-arrow:hover {
      background: var(--color-secondary);
      color: #013828;
      transform: translateY(-50%) scale(1.08);
      box-shadow: 0 0 15px rgba(212, 175, 55, 0.5);
    }

    .info-nav-arrow:focus-visible {
      outline: 3px solid var(--color-secondary);
      outline-offset: 3px;
      background: var(--color-secondary);
      color: #013828;
    }

    .info-nav-arrow.left { left: 1.5rem; }
    .info-nav-arrow.right { right: 1.5rem; }

    @media (max-width: 768px) {
      .info-nav-arrow { width: 44px; height: 44px; }
      .info-nav-arrow.left { left: 0.5rem; }
      .info-nav-arrow.right { right: 0.5rem; }
    }

    .info-dots-container {
      position: absolute;
      bottom: 1.25rem;
      left: 50%;
      transform: translateX(-50%);
      display: flex;
      align-items: center;
      gap: 0.5rem;
      z-index: 30;
    }

    .info-dot {
      background: rgba(255, 255, 255, 0.25);
      width: 8px;
      height: 6px;
      border-radius: 9999px;
      border: none;
      cursor: pointer;
      padding: 0;
      transition: all 300ms ease;
    }

    .info-dot:hover {
      background: rgba(255, 255, 255, 0.5);
    }

    .info-dot.active {
      background: var(--color-secondary);
      width: 32px;
      height: 6px;
      border-radius: 9999px;
    }

    /* Hostel Section */
    .hostels-section {
      padding: 4rem 1.5rem 5rem 1.5rem;
      background: var(--color-bg);
      border-bottom: 1px solid var(--color-border);
      position: relative;
    }
    .hostels-section h2 { 
      text-align: center; 
      font-size: 2.3rem; 
      color: var(--color-primary-deep); 
      margin-bottom: 0.5rem; 
      font-weight: 800; 
    }
    .section-subtitle {
      text-align: center;
      color: var(--color-text-muted);
      margin-bottom: 2rem;
      font-size: 1.05rem;
    }

    /* Filter Controls */
    .filter-bar {
      display: flex;
      justify-content: center;
      gap: 1rem;
      margin-bottom: 2.5rem;
      flex-wrap: wrap;
    }
    .filter-btn {
      background: #FFFFFF;
      color: var(--color-text-muted);
      border: 1.5px solid var(--color-border);
      padding: 0.6rem 1.5rem;
      border-radius: 30px;
      font-weight: 600;
      font-size: 0.95rem;
      cursor: pointer;
      transition: all 0.25s ease;
    }
    .filter-btn:hover {
      border-color: var(--color-primary);
      color: var(--color-primary);
    }
    .filter-btn.active {
      background: var(--color-primary);
      color: #FFFFFF;
      border-color: var(--color-primary);
      font-weight: 700;
      box-shadow: var(--shadow-sm);
    }

    /* Slider Container Wrapper */
    .slider-wrapper {
      position: relative;
      max-width: 1280px;
      margin: 0 auto;
      padding: 1rem 0;
    }

    .slider-container {
      display: flex;
      gap: 1.75rem;
      overflow-x: auto;
      scroll-behavior: smooth;
      padding: 1.25rem 0.5rem;
      scrollbar-width: none; /* Firefox */
      -ms-overflow-style: none; /* IE and Edge */
    }
    .slider-container::-webkit-scrollbar {
      display: none; /* Chrome, Safari, Opera */
      width: 0;
      height: 0;
    }

    /* Slider Arrows */
    .slider-arrow {
      position: absolute;
      top: 50%;
      transform: translateY(-50%);
      width: 48px;
      height: 48px;
      border-radius: 50%;
      background: #FFFFFF;
      border: 2px solid var(--color-primary);
      color: var(--color-primary);
      font-size: 1.5rem;
      display: flex;
      align-items: center;
      justify-content: center;
      cursor: pointer;
      z-index: 20;
      transition: all 0.25s ease;
      box-shadow: var(--shadow-sm);
    }
    .slider-arrow:hover {
      background: var(--color-primary);
      color: #FFFFFF;
      transform: translateY(-50%) scale(1.1);
      box-shadow: var(--shadow-md);
    }
    .slider-arrow.left { left: -20px; }
    .slider-arrow.right { right: -20px; }

    @media (max-width: 768px) {
      .slider-arrow.left { left: 5px; }
      .slider-arrow.right { right: 5px; }
    }

    /* Card Styling */
    .card {
      flex: 0 0 340px;
      background: linear-gradient(180deg, #FFFFFF 0%, #F4FBF7 100%);
      border: 1.5px solid var(--color-border);
      border-radius: var(--radius-card);
      overflow: hidden;
      box-shadow: var(--shadow-sm);
      transition: transform 0.35s cubic-bezier(0.175, 0.885, 0.32, 1.275), box-shadow 0.35s ease, border-color 0.35s ease;
      position: relative;
      box-sizing: border-box;
    }

    .card:hover {
      transform: translateY(-8px);
      border-color: var(--color-primary);
      box-shadow: var(--shadow-md);
      z-index: 10;
    }

    .card-img {
      height: 200px;
      background: #F1F5F9;
      background-size: cover;
      background-position: center top;
      position: relative;
    }
    .card-img::after {
      content: '';
      position: absolute;
      bottom: 0;
      left: 0;
      right: 0;
      height: 40px;
      background: linear-gradient(to top, rgba(255,255,255,1), rgba(255,255,255,0));
    }

    .card-body {
      padding: 1.5rem;
      display: flex;
      flex-direction: column;
      height: calc(100% - 200px);
      box-sizing: border-box;
    }

    .badge-row {
      display: flex;
      justify-content: space-between;
      align-items: center;
      margin-bottom: 0.75rem;
    }

    .badge {
      display: inline-block;
      padding: 0.3rem 0.85rem;
      border-radius: 50px;
      font-size: 0.8rem;
      font-weight: 700;
      letter-spacing: 0.5px;
    }
    .badge.male { background: #E0F2FE; color: #0369A1; border: 1px solid #7DD3FC; }
    .badge.female { background: #FCE4EC; color: #C2185B; border: 1px solid #F48FB1; }

    .rating-badge {
      font-size: 0.85rem;
      font-weight: 700;
      color: #B45309;
      background: #FEF3C7;
      padding: 0.25rem 0.6rem;
      border-radius: 6px;
      display: flex;
      align-items: center;
      gap: 0.25rem;
    }

    .card-title {
      font-size: 1.2rem;
      font-weight: 800;
      margin-bottom: 0.75rem;
      color: var(--color-primary-deep);
      line-height: 1.35;
      min-height: 3.2rem;
      display: -webkit-box;
      -webkit-line-clamp: 2;
      -webkit-box-orient: vertical;
      overflow: hidden;
    }
    
    .card-info {
      font-size: 0.88rem;
      color: var(--color-text-muted);
      margin-bottom: 1rem;
    }
    .card-info p { 
      margin: 0.35rem 0; 
      display: flex;
      align-items: center;
      gap: 0.5rem;
    }
    
    .amenities {
      display: flex;
      gap: 0.4rem;
      flex-wrap: wrap;
      margin-bottom: 1.5rem;
      margin-top: auto;
      min-height: 2.8rem;
    }
    .amenity-tag {
      display: inline-flex;
      align-items: center;
      gap: 0.35rem;
      background: #F0FDFA;
      border: 1px solid #99F6E4;
      padding: 0.25rem 0.55rem;
      border-radius: 6px;
      font-size: 0.75rem;
      color: #0F766E;
      font-weight: 600;
    }
    .amenity-icon {
      display: flex;
      align-items: center;
    }

    .btn-dark-details {
      display: inline-block;
      width: 100%;
      text-align: center;
      background: var(--color-primary);
      color: #FFFFFF;
      font-weight: 700;
      padding: 0.8rem 1.5rem;
      border-radius: var(--radius-btn);
      text-decoration: none;
      border: 1.5px solid var(--color-primary);
      transition: all 0.25s ease;
      box-sizing: border-box;
    }
    .btn-dark-details:hover {
      background: var(--color-primary-dark);
      border-color: var(--color-primary-dark);
      color: #FFFFFF;
      transform: translateY(-2px);
      box-shadow: var(--shadow-sm);
    }

    /* What Our Residents Say Section */
    .reviews-banner-section {
      background: linear-gradient(180deg, #FFFFFF 0%, #F4FBF7 100%);
      padding: 4.5rem 1.5rem 4rem 1.5rem;
      border-top: 1px solid var(--color-border);
      border-bottom: 1px solid var(--color-border);
    }

    .section-header-wrap {
      text-align: center;
      max-width: 720px;
      margin: 0 auto 3rem auto;
    }

    .section-badge {
      display: inline-block;
      padding: 0.35rem 0.9rem;
      background: rgba(212, 175, 55, 0.15);
      border: 1px solid var(--color-secondary);
      border-radius: 9999px;
      color: var(--color-secondary-dark);
      font-size: 0.78rem;
      font-weight: 800;
      letter-spacing: 0.05em;
      margin-bottom: 0.75rem;
    }

    .section-heading {
      font-size: 2.3rem;
      font-weight: 800;
      color: var(--color-primary-deep);
      margin-bottom: 0.75rem;
      letter-spacing: -0.02em;
    }

    .section-subheading {
      color: var(--color-text-muted);
      font-size: 1.05rem;
      line-height: 1.6;
    }

    .reviews-slider-wrapper {
      position: relative;
      max-width: 1280px;
      margin: 0 auto;
    }

    .reviews-slider-container {
      display: flex;
      gap: 1.5rem;
      overflow-x: auto;
      scroll-behavior: smooth;
      padding: 1rem 0.5rem 2rem 0.5rem;
      scrollbar-width: none;
      -ms-overflow-style: none;
    }

    .reviews-slider-container::-webkit-scrollbar {
      display: none;
    }

    .review-slide-card {
      flex: 0 0 380px;
      background: #FFFFFF;
      border: 1.5px solid var(--color-border);
      border-radius: var(--radius-card);
      padding: 1.75rem;
      position: relative;
      display: flex;
      flex-direction: column;
      justify-content: space-between;
      transition: all 0.3s ease;
      box-shadow: var(--shadow-sm);
    }

    .review-slide-card:hover {
      transform: translateY(-5px);
      border-color: var(--color-primary);
      box-shadow: var(--shadow-md);
    }

    .quote-mark {
      position: absolute;
      top: 0.8rem;
      right: 1.5rem;
      font-size: 4rem;
      color: rgba(1, 92, 58, 0.1);
      font-family: Georgia, serif;
      pointer-events: none;
      line-height: 1;
    }

    .rev-card-header {
      display: flex;
      align-items: center;
      gap: 0.85rem;
      margin-bottom: 1rem;
    }

    .avatar-badge {
      width: 44px;
      height: 44px;
      border-radius: 50%;
      background: linear-gradient(135deg, #D4AF37 0%, #B8962A 100%);
      color: #013828;
      font-weight: 800;
      font-size: 0.95rem;
      display: flex;
      align-items: center;
      justify-content: center;
      flex-shrink: 0;
    }

    .meta { flex: 1; }
    .meta .name { font-size: 1.02rem; font-weight: 700; color: var(--color-primary-deep); margin: 0 0 0.15rem 0; }
    .meta .dept { font-size: 0.8rem; color: var(--color-text-muted); margin: 0; }

    .star-rating {
      display: flex;
      align-items: center;
      gap: 0.25rem;
      background: rgba(251, 191, 36, 0.12);
      border: 1px solid rgba(251, 191, 36, 0.25);
      padding: 0.25rem 0.65rem;
      border-radius: 9999px;
      color: #FBBF24;
      font-weight: 800;
      font-size: 0.85rem;
    }

    .hostel-pill-link {
      display: inline-flex;
      align-items: center;
      gap: 0.4rem;
      align-self: flex-start;
      padding: 0.28rem 0.65rem;
      background: #F4FBF7;
      border: 1px solid var(--color-border);
      border-radius: 6px;
      color: var(--color-primary-dark);
      font-size: 0.78rem;
      font-weight: 600;
      text-decoration: none;
      margin-bottom: 1rem;
      transition: all 200ms ease;
    }

    .hostel-pill-link:hover {
      background: var(--color-primary);
      color: #FFFFFF;
    }

    .rev-comment {
      color: var(--color-text-main);
      font-size: 0.92rem;
      line-height: 1.6;
      margin-bottom: 1.25rem;
      font-style: italic;
    }

    .rev-card-footer {
      display: flex;
      justify-content: space-between;
      align-items: center;
      padding-top: 0.85rem;
      border-top: 1px solid var(--color-border);
      font-size: 0.8rem;
    }

    .date-badge { color: var(--color-text-muted); }
    .read-all-link { color: var(--color-primary); font-weight: 700; text-decoration: none; }
    .read-all-link:hover { text-decoration: underline; }

    .rev-arrow {
      position: absolute;
      top: 50%;
      transform: translateY(-50%);
      width: 44px;
      height: 44px;
      border-radius: 50%;
      background: #FFFFFF;
      border: 1.5px solid var(--color-primary);
      color: var(--color-primary);
      font-size: 1.2rem;
      display: flex;
      align-items: center;
      justify-content: center;
      cursor: pointer;
      z-index: 10;
      box-shadow: var(--shadow-sm);
      transition: all 0.25s ease;
    }

    .rev-arrow.left { left: -22px; }
    .rev-arrow.right { right: -22px; }
    .rev-arrow:hover { background: var(--color-primary); color: #FFFFFF; }

    .reviews-cta-bar {
      text-align: center;
      margin-top: 2rem;
    }

    .btn-all-reviews {
      display: inline-flex;
      align-items: center;
      gap: 0.6rem;
      padding: 0.85rem 2rem;
      background: linear-gradient(135deg, #015C3A 0%, #013828 100%);
      color: #FFFFFF;
      font-weight: 800;
      font-size: 0.95rem;
      border-radius: 9999px;
      text-decoration: none;
      box-shadow: var(--shadow-md);
      transition: all 0.3s ease;
    }

    .btn-all-reviews:hover {
      transform: translateY(-2px);
      box-shadow: var(--shadow-lg);
    }

    @media (max-width: 768px) {
      .review-slide-card { flex: 0 0 300px; }
      .rev-arrow.left { left: 5px; }
      .rev-arrow.right { right: 5px; }
    }
    .merit-home-section { max-width: 1200px; margin: 3rem auto 1rem; padding: 0 1.5rem; }
    .merit-cards-stack { display: flex; flex-direction: column; gap: 1.5rem; margin-top: 1.5rem; }
    .merit-round-card { background: #fff; border: 1px solid #e2e8f0; border-radius: 14px; padding: 1.35rem; box-shadow: 0 4px 14px rgba(1, 56, 40, 0.06); }
    .mr-card-head { display: flex; justify-content: space-between; align-items: center; gap: 1rem; flex-wrap: wrap; margin-bottom: 1rem; }
    .mr-card-title { margin: 0; font-size: 1.2rem; font-weight: 800; color: #013828; }
    .mr-chips { display: flex; gap: 0.5rem; flex-wrap: wrap; margin-top: 0.35rem; }
    .mr-chip { font-size: 0.78rem; font-weight: 700; padding: 0.2rem 0.65rem; border-radius: 999px; background: #f1f5f9; color: #334155; }
    .mr-chip.green { background: #dcfce7; color: #166534; }
    .mr-chip.amber { background: #fef3c7; color: #92400e; }
    .btn-view-full { background: #015C3A; color: #fff; text-decoration: none; padding: 0.55rem 1.05rem; border-radius: 8px; font-weight: 700; font-size: 0.88rem; }
    .mr-table-wrap { overflow-x: auto; border: 1px solid #e2e8f0; border-radius: 10px; }
    .mr-table { width: 100%; border-collapse: collapse; font-size: 0.84rem; }
    .mr-table th { background: linear-gradient(135deg, #013828, #015C3A); color: #D4AF37; text-align: left; padding: 0.6rem 0.75rem; font-weight: 700; }
    .mr-table td { padding: 0.55rem 0.75rem; border-bottom: 1px solid #f1f5f9; color: #1e293b; }
    .mr-badge { padding: 0.16rem 0.52rem; border-radius: 999px; font-size: 0.73rem; font-weight: 700; }
    .mr-badge.green { background: #dcfce7; color: #166534; }
    .mr-badge.amber { background: #fef3c7; color: #92400e; }
  `]
})
export class HomeComponent implements OnInit, OnDestroy {
  private publicService = inject(PublicService);
  private publicMeritService = inject(PublicMeritService);
  private sanitizer = inject(DomSanitizer);
  private cdr = inject(ChangeDetectorRef);
  readonly allocationState = inject(AllocationStateService);

  @ViewChild('sliderContainer') sliderContainer!: ElementRef<HTMLDivElement>;

  hostels: HostelSummary[] = [];
  newsBarItems: NewsBarItemDto[] = [];
  newsBarEnabled = false;
  activeFilter: 'All' | 'Male' | 'Female' = 'All';

  // Hero Text Slider Dataset (5 Variants)
  heroSlides: HeroSlide[] = [
    {
      id: 1,
      theme: 'Core & Institutional',
      header: 'Your Hostel. Your Place. Your University.',
      subheader: 'Apply for hostel accommodation through a transparent, merit-based digital system. Experience comfortable living at the University of Sindh.'
    },
    {
      id: 2,
      theme: 'Modern & Streamlined',
      header: 'Smart Living. Seamless Allotment. Campus Life.',
      subheader: 'Easily apply for on-campus housing through an automated, fair, and digital portal designed for students of the University of Sindh.'
    },
    {
      id: 3,
      theme: 'Comfort & Community',
      header: 'Find Your Home Away From Home.',
      subheader: 'Secure your hostel accommodation with a fast, merit-driven online process and step into an engaging, supportive campus community.'
    },
    {
      id: 4,
      theme: 'Integrity & Efficiency',
      header: 'Effortless Allotment. Guaranteed Fairness.',
      subheader: 'A unified digital platform ensuring seamless, merit-based hostel reservations and safe, comfortable living across all university blocks.'
    },
    {
      id: 5,
      theme: 'Digital & Accessible',
      header: 'Your Room. Your Community. Simplified.',
      subheader: 'Eliminate paperwork with our automated allotment system—connecting you to secure, modern student housing in just a few clicks.'
    }
  ];

  currentSlideIndex = 0;
  isPaused = false;
  private autoSlideTimer: any = null;

  // Info Banner Dataset (5 Variants with Campus & Hostel Imagery)
  infoBannerSlides: InfoSlide[] = [
    {
      id: 1,
      image: '/assets/home/slider/campus-hostels.webp',
      image800: '/assets/home/slider/campus-hostels-800.webp',
      title: 'University of Sindh Hostels',
      subtitle: 'Located across the scenic Jamshoro campus, our residential halls offer modern accommodation for both male and female scholars.',
      bullets: [
        { label: '100% Automated Process', desc: 'Digital merit calculation eliminating paper delays.' },
        { label: 'Real-Time Room Status', desc: 'Instant tracking of capacity, vacancy, and floor plans.' },
        { label: 'Direct Fee Processing', desc: 'Secure challan generation and verification online.' }
      ]
    },
    {
      id: 2,
      image: '/assets/home/slider/safe-courtyard.webp',
      image800: '/assets/home/slider/safe-courtyard-800.webp',
      title: 'Safe, Comfortable & Student-Centric',
      subtitle: 'Dedicated residential blocks designed to provide peace of mind, high security, and a productive environment for academic focus.',
      bullets: [
        { label: '24/7 Security Protocols', desc: 'Gated perimeters, CCTV coverage, and dedicated wardens.' },
        { label: 'Modern Utility Access', desc: 'High-speed campus Wi-Fi, RO filtered water, and power backup.' },
        { label: 'Dedicated Dining', desc: 'Subsidized mess facilities with daily monitored hygienic meals.' }
      ]
    },
    {
      id: 3,
      image: '/assets/home/slider/study-hall.webp',
      image800: '/assets/home/slider/study-hall-800.webp',
      title: 'Designed for Academic Focus',
      subtitle: 'Experience living spaces crafted to support late-night study sessions, group discussions, and research work.',
      bullets: [
        { label: 'Quiet Study Halls', desc: 'Dedicated air-conditioned reading halls inside hostel premises.' },
        { label: 'Close to Departments', desc: 'Walking distance to main academic faculties and central library.' },
        { label: 'Research-Friendly Blocks', desc: 'Low-occupancy wings tailored for postgraduate scholars.' }
      ]
    },
    {
      id: 4,
      image: '/assets/home/slider/student-lounge.webp',
      image800: '/assets/home/slider/student-lounge-800.webp',
      title: 'A Thriving Student Community',
      subtitle: 'Join thousands of students from diverse regions, building lifelong connections and engaging in campus life.',
      bullets: [
        { label: 'Recreational Lounges', desc: 'Common rooms equipped with TV, table tennis, and indoor games.' },
        { label: 'Sports & Grounds Access', desc: 'Immediate access to central campus sports complexes and fields.' },
        { label: 'Student Support Desk', desc: 'Dedicated hostel administration for quick dispute and query resolution.' }
      ]
    },
    {
      id: 5,
      image: '/assets/home/slider/modern-dorm-room.webp',
      image800: '/assets/home/slider/modern-dorm-room-800.webp',
      title: 'Effortless Online Room Allotment',
      subtitle: 'Skip long queues and paperwork with our direct portal connecting you to comfortable student housing in just a few clicks.',
      bullets: [
        { label: 'Instant Eligibility Check', desc: 'Apply with your student roll number in under 2 minutes.' },
        { label: 'Transparent Allotment Lists', desc: 'Public, tamper-proof merit lists published every session.' },
        { label: 'Hostel Switch & Requests', desc: 'Streamlined online applications for room transfers and renewals.' }
      ]
    }
  ];

  @ViewChild('tickerHalf') tickerHalfRef?: ElementRef<HTMLElement>;
  currentInfoSlideIndex = 0;
  infoPaused = false;
  private infoSlideTimer: any = null;
  private heroTouchStartX = 0;
  private infoTouchStartX = 0;
  readonly prefersReducedMotion = typeof window !== 'undefined' && window.matchMedia('(prefers-reduced-motion: reduce)').matches;
  newsBarSpeed = 45;
  readonly tickerDurationSec = signal(30);
  reducedMotionNewsIndex = 0;
  private reducedNewsTimer: any = null;
  publishedLists: any[] = [];
  slideIntervalMs = 6000;

  get repeatedNewsItems(): NewsBarItemDto[] {
    if (!this.newsBarItems || this.newsBarItems.length === 0) return [];
    const minItems = 6;
    const copies = Math.max(1, Math.ceil(minItems / this.newsBarItems.length));
    const out: NewsBarItemDto[] = [];
    for (let i = 0; i < copies; i++) {
      out.push(...this.newsBarItems);
    }
    return out;
  }

  private recomputeTickerDuration() {
    setTimeout(() => {
      const el = this.tickerHalfRef?.nativeElement;
      const halfWidth = el ? el.offsetWidth : 0;
      const speed = this.newsBarSpeed > 0 ? this.newsBarSpeed : 45;
      if (halfWidth > 0) {
        this.tickerDurationSec.set(Math.max(8, Math.round((halfWidth / speed) * 10) / 10));
      }
    }, 50);
  }

  ngOnInit() {
    this.startHeroAutoSlide();
    this.startInfoBannerTimer();

    this.publicService.getHostels().subscribe({
      next: (data) => {
        this.hostels = data || [];
        this.cdr.detectChanges();
      },
      error: (err) => console.error('Failed to load hostels', err)
    });

    this.publicService.getNewsBar().subscribe({
      next: (res) => {
        this.newsBarEnabled = Boolean(res?.enabled);
        this.newsBarItems = res?.items || [];
        this.newsBarSpeed = [30, 45, 70].includes(Number((res as any)?.speed)) ? Number((res as any).speed) : 45;
        this.cdr.detectChanges();
        if (this.prefersReducedMotion && this.newsBarItems.length > 1) {
          this.reducedNewsTimer = setInterval(() => {
            this.reducedMotionNewsIndex = (this.reducedMotionNewsIndex + 1) % this.newsBarItems.length;
            this.cdr.detectChanges();
          }, 5000);
        } else {
          this.recomputeTickerDuration();
        }
      },
      error: () => {
        this.newsBarEnabled = false;
        this.newsBarItems = [];
      }
    });

    this.publicMeritService.getSummary().subscribe({
      next: (res) => {
        this.publishedLists = res?.lists || [];
        this.cdr.detectChanges();
      },
      error: () => { this.publishedLists = []; }
    });
  }

  ngOnDestroy() {
    this.stopHeroAutoSlide();
    this.stopInfoBannerTimer();
    if (this.reducedNewsTimer) {
      clearInterval(this.reducedNewsTimer);
      this.reducedNewsTimer = null;
    }
  }

  // Info Banner Auto Slide Logic (5000ms crossfade cycle)
  startInfoBannerTimer() {
    this.stopInfoBannerTimer();
    if (this.prefersReducedMotion) return;
    this.infoSlideTimer = setInterval(() => {
      if (!this.infoPaused) {
        this.currentInfoSlideIndex = (this.currentInfoSlideIndex + 1) % this.infoBannerSlides.length;
      }
    }, 5000);
  }

  pauseInfoSlider() {
    this.infoPaused = true;
  }

  resumeInfoSlider() {
    this.infoPaused = false;
  }

  onSlideImgError(event: Event) {
    const img = event.target as HTMLImageElement | null;
    if (img) {
      img.style.display = 'none';
    }
  }

  onHeroTouchStart(e: TouchEvent) {
    this.heroTouchStartX = e.changedTouches[0]?.clientX ?? 0;
  }

  onHeroTouchEnd(e: TouchEvent) {
    const dx = (e.changedTouches[0]?.clientX ?? 0) - this.heroTouchStartX;
    if (Math.abs(dx) > 40) {
      if (dx < 0) this.nextSlideManual();
      else this.prevSlide();
    }
  }

  onInfoTouchStart(e: TouchEvent) {
    this.infoTouchStartX = e.changedTouches[0]?.clientX ?? 0;
  }

  onInfoTouchEnd(e: TouchEvent) {
    const dx = (e.changedTouches[0]?.clientX ?? 0) - this.infoTouchStartX;
    if (Math.abs(dx) > 40) {
      if (dx < 0) this.nextInfoSlideManual();
      else this.prevInfoSlide();
    }
  }

  stopInfoBannerTimer() {
    if (this.infoSlideTimer) {
      clearInterval(this.infoSlideTimer);
      this.infoSlideTimer = null;
    }
  }

  prevInfoSlide() {
    this.currentInfoSlideIndex = (this.currentInfoSlideIndex - 1 + this.infoBannerSlides.length) % this.infoBannerSlides.length;
    this.startInfoBannerTimer();
  }

  nextInfoSlideManual() {
    this.currentInfoSlideIndex = (this.currentInfoSlideIndex + 1) % this.infoBannerSlides.length;
    this.startInfoBannerTimer();
  }

  goToInfoSlide(index: number) {
    this.currentInfoSlideIndex = index;
    this.startInfoBannerTimer();
  }

  // Hero Auto Slider Logic
  startHeroAutoSlide() {
    this.stopHeroAutoSlide();
    if (this.prefersReducedMotion) return;
    this.autoSlideTimer = setInterval(() => {
      if (!this.isPaused) {
        this.nextSlide();
      }
    }, this.slideIntervalMs);
  }

  stopHeroAutoSlide() {
    if (this.autoSlideTimer) {
      clearInterval(this.autoSlideTimer);
      this.autoSlideTimer = null;
    }
  }

  nextSlide() {
    this.currentSlideIndex = (this.currentSlideIndex + 1) % this.heroSlides.length;
  }

  prevSlide() {
    this.currentSlideIndex = (this.currentSlideIndex - 1 + this.heroSlides.length) % this.heroSlides.length;
    this.startHeroAutoSlide();
  }

  nextSlideManual() {
    this.nextSlide();
    this.startHeroAutoSlide();
  }

  goToSlide(index: number) {
    this.currentSlideIndex = index;
    this.startHeroAutoSlide();
  }

  scrollToHostels(event: Event) {
    event.preventDefault();
    const hostelsElement = document.getElementById('hostels');
    if (hostelsElement) {
      hostelsElement.scrollIntoView({ behavior: 'smooth', block: 'start' });
    }
  }

  pauseHeroSlider() {
    this.isPaused = true;
  }

  resumeHeroSlider() {
    this.isPaused = false;
  }

  get filteredHostels(): HostelSummary[] {
    if (this.activeFilter === 'All') {
      return this.hostels;
    }
    return this.hostels.filter(h => h.gender.toLowerCase() === this.activeFilter.toLowerCase());
  }

  setFilter(filter: 'All' | 'Male' | 'Female') {
    this.activeFilter = filter;
    if (this.sliderContainer) {
      this.sliderContainer.nativeElement.scrollTo({ left: 0, behavior: 'smooth' });
    }
  }

  scrollSlider(direction: 'left' | 'right') {
    if (this.sliderContainer) {
      const scrollAmount = 360;
      const currentScroll = this.sliderContainer.nativeElement.scrollLeft;
      this.sliderContainer.nativeElement.scrollTo({
        left: direction === 'left' ? currentScroll - scrollAmount : currentScroll + scrollAmount,
        behavior: 'smooth'
      });
    }
  }

  getAmenityIcon(amenity: string): SafeHtml {
    const a = amenity.toLowerCase();
    let svg = '';
    if (a.includes('wifi') || a.includes('internet')) {
      svg = `<svg width="13" height="13" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="M5 12.55a11 11 0 0 1 14.08 0"></path><path d="M1.42 9a16 16 0 0 1 21.16 0"></path><path d="M8.53 16.11a6 6 0 0 1 6.95 0"></path><line x1="12" y1="20" x2="12.01" y2="20"></line></svg>`;
    } else if (a.includes('mess') || a.includes('dining') || a.includes('cafeteria') || a.includes('food')) {
      svg = `<svg width="13" height="13" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="M18 8h1a4 4 0 0 1 0 8h-1"></path><path d="M2 8h16v9a4 4 0 0 1-4 4H6a4 4 0 0 1-4-4V8z"></path><line x1="6" y1="1" x2="6" y2="4"></line><line x1="10" y1="1" x2="10" y2="4"></line><line x1="14" y1="1" x2="14" y2="4"></line></svg>`;
    } else if (a.includes('security') || a.includes('cctv') || a.includes('guarded') || a.includes('gate')) {
      svg = `<svg width="13" height="13" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="M12 22s8-4 8-10V5l-8-3-8 3v7c0 6 8 10 8 10z"></path></svg>`;
    } else if (a.includes('study') || a.includes('reading') || a.includes('library')) {
      svg = `<svg width="13" height="13" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="M4 19.5A2.5 2.5 0 0 1 6.5 17H20"></path><path d="M6.5 2H20v20H6.5A2.5 2.5 0 0 1 4 19.5v-15A2.5 2.5 0 0 1 6.5 2z"></path></svg>`;
    } else if (a.includes('water') || a.includes('plant') || a.includes('filter') || a.includes('ro')) {
      svg = `<svg width="13" height="13" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="M12 2.69l5.66 5.66a8 8 0 1 1-11.31 0z"></path></svg>`;
    } else if (a.includes('laundry')) {
      svg = `<svg width="13" height="13" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><rect x="3" y="2" width="18" height="20" rx="2"></rect><circle cx="12" cy="13" r="5"></circle><line x1="8" y1="6" x2="8.01" y2="6"></line><line x1="12" y1="6" x2="12.01" y2="6"></line></svg>`;
    } else if (a.includes('generator') || a.includes('power') || a.includes('backup')) {
      svg = `<svg width="13" height="13" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><polygon points="13 2 3 14 12 14 11 22 21 10 12 10 13 2"></polygon></svg>`;
    } else if (a.includes('bath') || a.includes('bathroom') || a.includes('attached')) {
      svg = `<svg width="13" height="13" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="M4 12h16a1 1 0 0 1 1 1v3a4 4 0 0 1-4 4H7a4 4 0 0 1-4-4v-3a1 1 0 0 1 1-1z"></path><path d="M6 12V5a2 2 0 0 1 2-2h3a2 2 0 0 1 2 2v2"></path></svg>`;
    } else if (a.includes('sport') || a.includes('game') || a.includes('ground') || a.includes('gym')) {
      svg = `<svg width="13" height="13" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><circle cx="12" cy="12" r="10"></circle><path d="M12 2a14.5 14.5 0 0 0 0 20 14.5 14.5 0 0 0 0-20"></path><path d="M2 12h20"></path></svg>`;
    } else {
      svg = `<svg width="12" height="12" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.5" stroke-linecap="round" stroke-linejoin="round"><polyline points="20 6 9 17 4 12"></polyline></svg>`;
    }
    return this.sanitizer.bypassSecurityTrustHtml(svg);
  }

  isExternalLink(link: string | null | undefined): boolean {
    return /^https:\/\//i.test(String(link || ''));
  }
}

