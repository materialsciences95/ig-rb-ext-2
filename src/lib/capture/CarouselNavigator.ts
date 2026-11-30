// Carousel Navigator - carousel detection and slide navigation
// Implements ICarouselNavigator interface

import type { LogFn } from './types';
import type { IVisibilityChecker, ICarouselNavigator } from './interfaces';
import {
  ARTICLE_SELECTORS,
  CAROUSEL_INDICATOR_SELECTORS,
  NEXT_BUTTON_LABELS,
  MAX_CAROUSEL_SLIDES,
  CAROUSEL_SLIDE_DELAY,
  CAROUSEL_SCAN_DELAY,
} from './constants';

export class CarouselNavigator implements ICarouselNavigator {
  constructor(
    private log: LogFn,
    private visibilityChecker: IVisibilityChecker,
    private isRunning: () => boolean,
    private isAutoNavActive: () => boolean
  ) {}

  // ==================== DETECTION ====================

  isCarouselPost(): boolean {
    const container = this.visibilityChecker.getForegroundContainer();
    if (!container) return false;

    // Strategy 1: Multiple indicator selectors for dots
    for (const selector of CAROUSEL_INDICATOR_SELECTORS) {
      try {
        const indicators = container.querySelectorAll(selector);
        if (indicators.length > 1) {
          const first = indicators[0] as HTMLElement;
          // Dots are typically small circular elements
          if (first.clientWidth > 2 && first.clientWidth < 25 && 
              first.clientHeight > 2 && first.clientHeight < 25) {
            return true;
          }
        }
      } catch {}
    }

    // Strategy 2: Check for visible next button
    const nextButton = this.findCarouselNextButton();
    if (nextButton && this.visibilityChecker.isElementVisible(nextButton)) {
      return true;
    }

    // Strategy 3: Check for aria-label containing slide/carousel
    const carouselLabels = container.querySelectorAll(
      '[aria-label*="slide" i], [aria-label*="carousel" i], [aria-roledescription*="carousel" i]'
    );
    if (carouselLabels.length > 0) {
      return true;
    }

    // Strategy 4: Check for list with multiple items (common carousel pattern)
    const lists = container.querySelectorAll('ul[style*="translate"], div[style*="translate"]');
    for (const list of lists) {
      const items = list.querySelectorAll('li, > div');
      if (items.length > 1) {
        return true;
      }
    }

    return false;
  }

  // ==================== BUTTON FINDING ====================

  findCarouselNextButton(): Element | null {
    // Build containers list using resilient selectors
    const containers: Element[] = [];
    for (const sel of ARTICLE_SELECTORS) {
      const el = document.querySelector(sel);
      if (el && this.visibilityChecker.isElementVisible(el)) containers.push(el);
    }
    if (containers.length === 0) containers.push(document.body);
    
    for (const container of containers) {
      // Try all known next button labels
      for (const label of NEXT_BUTTON_LABELS) {
        // Button with aria-label
        const nextBtn = container.querySelector(`button[aria-label="${label}"]`);
        if (nextBtn && this.visibilityChecker.isElementVisible(nextBtn)) return nextBtn;
        
        // SVG with aria-label inside button
        const svg = container.querySelector(`svg[aria-label="${label}"]`);
        if (svg) {
          const btn = svg.closest('button, div[role="button"]');
          if (btn && this.visibilityChecker.isElementVisible(btn)) return btn;
        }
      }
      
      // Fallback: Right-side button within article bounds (position-based detection)
      const rect = container.getBoundingClientRect();
      for (const btn of container.querySelectorAll('button, div[role="button"]')) {
        const br = btn.getBoundingClientRect();
        const onRight = br.left > rect.left + rect.width * 0.6;
        const centered = br.top > rect.top + rect.height * 0.2 && br.bottom < rect.bottom - rect.height * 0.2;
        if (onRight && centered && (btn as HTMLElement).offsetParent && br.width < 60 && br.height < 60) {
          return btn;
        }
      }
    }
    
    return null;
  }

  // ==================== NAVIGATION ====================

  async navigateCarousel(scanPage: () => number): Promise<number> {
    let total = 0;
    let index = 0;
    
    while (this.isAutoNavActive() && this.isRunning() && index < MAX_CAROUSEL_SLIDES) {
      // Find next button first - if none, we're done (single image/video or carousel end)
      const nextBtn = this.findCarouselNextButton();
      if (!nextBtn) break;
      
      index++;
      this.log(`Carousel slide ${index + 1}...`, 'info');
      (nextBtn as HTMLElement).click();
      
      await this.sleep(CAROUSEL_SLIDE_DELAY);
      if (!this.isAutoNavActive() || !this.isRunning()) return total;
      
      total += scanPage();
      await this.sleep(CAROUSEL_SCAN_DELAY);
    }
    
    return total;
  }

  private sleep(ms: number): Promise<void> {
    return new Promise(r => setTimeout(r, ms));
  }
}
