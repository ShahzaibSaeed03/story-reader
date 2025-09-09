import { Component, ElementRef, Renderer2, ViewChild, OnDestroy } from '@angular/core';
import { CommonModule } from '@angular/common';
import { FormsModule } from '@angular/forms';
import * as mammoth from 'mammoth';

@Component({
  selector: 'app-main',
  standalone: true,
  imports: [CommonModule, FormsModule],
  templateUrl: './main.component.html',
  styleUrls: ['./main.component.css'],
})
export class MainComponent implements OnDestroy {
  @ViewChild('fraseDiv') fraseDiv!: ElementRef<HTMLDivElement>;
  @ViewChild('fileInput') fileInput!: ElementRef<HTMLInputElement>;

  // ===== UI state =====
  inputText = '';
  inputSize = '18';
  inputMax = '100';
  inputSpeed = '40';

  scrollTimer: number = 10;      // popup duration (s)
  verticalSpeed: number = 20;    // vertical animation total duration (s)

  texto = '';
  fileName = '';
  animacionPausada = false;

  showVerticalScroll = false;
  scrollEndTimeout: any;
  remainingTime = 0;
  private timerInterval: any;
  showEmptyPopup = false;
  popupTitle = 'No text found';
  popupMessage = 'Please enter a sentence or upload a file that contains text.';

  allowedFileTypes = ['.docx', '.doc', '.txt'];

  // === HORIZONTAL MOTION (NO GAP) ===
  zigzagAmplitude: number = 80; // px
  zigzagCycle: number = 10;      // seconds per cross (half-cycle)

  // Colors
  private readonly RED_COLOR = '#FFB6B6';
  private readonly BLUE_COLOR = '#AFFFFF';

  // Color swap period (seconds)
  private readonly COLOR_SWAP_SEC = 2;

  // (kept for reference; not used for vertical anymore)
  private readonly DURATION_MIN = 0.05;

  constructor(private renderer: Renderer2, private elementRef: ElementRef) {}

  // ---------- OPEN PICKER ----------
  openFilePicker() {
    this.fileInput?.nativeElement.click();
  }

  // ---------- FILE UPLOAD ----------
  onFileSelected(event: Event) {
this.inputText = '';   // ✅ clears manual text if a file is chosen
this.texto = 'Loading file...';
    const input = event.target as HTMLInputElement;
    const file = input.files?.[0];
    if (!file) return;

    const extIndex = file.name.lastIndexOf('.');
    const fileExt = extIndex >= 0 ? file.name.substring(extIndex).toLowerCase() : '';

    // Validate extension
    if (!this.allowedFileTypes.includes(fileExt)) {
      alert('Please upload only .doc, .docx, or .txt files');
      input.value = '';
      this.fileName = '';
      return;
    }

    // Update filename display and clear manual text
    this.fileName = file.name;
    this.inputText = '';
    this.texto = 'Loading file...';

    const reader = new FileReader();
    reader.onload = async (e: any) => {
      try {
        if (fileExt === '.docx' || fileExt === '.doc') {
          const result = await mammoth.convertToHtml({ arrayBuffer: e.target.result });
          this.texto = this.normalizeImportedHtml(result.value || '');
        } else {
          // Plain text → wrap in <pre> to preserve newlines, then normalize (no effect if no inline styles)
          const raw = (e.target.result || '') as string;
          this.texto = this.normalizeImportedHtml(
            `<pre style="white-space:pre-wrap;margin:0;">${this.escapeHtml(raw)}</pre>`
          );
        }
        this.showVerticalScroll = false;
      } catch (error) {
        console.error('Error reading file:', error);
        this.texto = 'Error: Could not read file content';
        input.value = '';
        this.fileName = '';
      }
    };

    if (fileExt === '.docx' || fileExt === '.doc') {
      reader.readAsArrayBuffer(file);
    } else {
      reader.readAsText(file);
    }
  }

  // ---------- ANIMATION CONTROL ----------
  pausarAnimacion() {
    this.animacionPausada = true;
    clearTimeout(this.scrollEndTimeout);
    clearInterval(this.timerInterval);
    this.showVerticalScroll = false;
  }

  restartVerticalScroll() {
    this.showVerticalScroll = false;
    clearTimeout(this.scrollEndTimeout);
    setTimeout(() => {
      this.showVerticalScroll = true;
      const duration = this.scrollTimer;
      this.scrollEndTimeout = setTimeout(() => {
        this.showVerticalScroll = false;
      }, duration * 1000);
    }, 50);
  }

  getScrollDuration(): number {
    return (this.scrollTimer || 1) * 1000;
  }

  startTimer() {
    clearInterval(this.timerInterval);
    this.remainingTime = this.scrollTimer;
    this.timerInterval = setInterval(() => {
      this.remainingTime--;
      if (this.remainingTime <= 0) clearInterval(this.timerInterval);
    }, 1000);
  }

  // ---------- VERTICAL + HORIZONTAL (NO GAP) + CONDITIONAL COLOR SWAP ----------
  onStart() {
    if (!this.inputText && !this.texto) {
      alert('⚠️ Please add some sentence or upload a file.');
      return;
    }
    if (this.inputText) this.texto = this.inputText;

    this.animacionPausada = false;
    clearInterval(this.timerInterval);
    clearTimeout(this.scrollEndTimeout);
    this.showVerticalScroll = false;

    setTimeout(() => {
      this.showVerticalScroll = true;
      this.remainingTime = this.scrollTimer;
      this.startTimer();

      setTimeout(() => {
        const elements = this.elementRef.nativeElement.querySelectorAll('.content');

        elements.forEach((el: HTMLElement, idx: number) => {
          const parent = el.parentElement;
          if (!parent) return;

          parent.style.position = 'relative';
          parent.style.overflow = 'hidden';

          const containerHeight = parent.offsetHeight;
          const textHeight = el.scrollHeight;

          // Coerce inputs to numbers
          const rawDuration = +this.verticalSpeed || 0;           // seconds
          const A = Math.max(0, +this.zigzagAmplitude || 0);      // px
          const cross = Math.max(0, +this.zigzagCycle || 0);      // sec per cross
          const periodSec = Math.max(0.1, cross * 2);             // full L-R-L period
          const doColorSwap = (cross === 0);

          // Clean previous style/dupes
          const styleId = `scrollTextStyle-${Date.now()}-${idx}`;
          document.getElementById('scrollTextStyle')?.remove();
          document.getElementById(styleId)?.remove();
          parent.querySelectorAll('.content-duplicate').forEach(e => e.remove());

          // Global font-size override for clones (beats Word inline font-sizes)
          const sizingCss = `
            .content-duplicate {
              font-size: var(--fs, ${this.inputSize}px) !important;
              line-height: var(--lh, 1.35) !important;
            }
            .content-duplicate * {
              font-size: inherit !important;
              line-height: inherit !important;
            }
          `;

          // Helper: make centered clones
          const makeCenteredClones = () => {
            const red = el.cloneNode(true) as HTMLElement;
            red.classList.add('content-duplicate');
            red.style.position = 'absolute';
            red.style.top = '50%';
            red.style.left = '50%';
            red.style.transform = 'translate(-50%, -50%)';
            red.style.pointerEvents = 'none';
            red.style.color = this.RED_COLOR;

            const blue = el.cloneNode(true) as HTMLElement;
            blue.classList.add('content-duplicate');
            blue.style.position = 'absolute';
            blue.style.top = '50%';
            blue.style.left = '50%';
            blue.style.transform = 'translate(-50%, -50%)';
            blue.style.pointerEvents = 'none';
            blue.style.color = this.BLUE_COLOR;

            // set size vars on clones
            const fs = `${this.inputSize}px`;
            const lh = '1.35';
            red.style.setProperty('--fs', fs);
            blue.style.setProperty('--fs', fs);
            red.style.setProperty('--lh', lh);
            blue.style.setProperty('--lh', lh);

            el.style.visibility = 'hidden';
            parent.appendChild(red);
            parent.appendChild(blue);
            return { red, blue };
          };

          // ===== CASE 1 & 2: verticalSpeed <= 0 =====
          if (rawDuration <= 0) {
            const { red, blue } = makeCenteredClones();

            if (cross > 0 && A > 0) {
              // CASE 2: centered left-right zigzag only (no vertical)
              let kfRed = '', kfBlue = '';
              const omega = (2 * Math.PI) / periodSec;
              const phase = Math.PI / 2; // start at +A for immediate visible offset

              for (let i = 0; i <= 100; i += 1) {
                const progress = i / 100;
                const t = progress * periodSec;
                const x = A * Math.sin(omega * t + phase);
                kfRed  += `${i}% { transform: translate(-50%, -50%) translateX(${ x }px); }`;
                kfBlue += `${i}% { transform: translate(-50%, -50%) translateX(${ -x }px); }`;
              }

              const styleTag = document.createElement('style');
              styleTag.id = styleId;
              styleTag.innerHTML = `
                ${sizingCss}
                @keyframes zigzagOnlyRed  { ${kfRed} }
                @keyframes zigzagOnlyBlue { ${kfBlue} }
              `;
              document.head.appendChild(styleTag);

              red.style.animation  = `zigzagOnlyRed ${periodSec}s linear infinite`;
              blue.style.animation = `zigzagOnlyBlue ${periodSec}s linear infinite`;
              red.style.animationPlayState  = this.animacionPausada ? 'paused' : 'running';
              blue.style.animationPlayState = this.animacionPausada ? 'paused' : 'running';
            } else {
              // CASE 1: static center + color swap (apply static amplitude offset if A > 0)
              const styleTag = document.createElement('style');
              styleTag.id = styleId;
              styleTag.innerHTML = `
                ${sizingCss}
                @keyframes colorSwapRed {
                  0%, 50%   { color: ${this.RED_COLOR}; }
                  51%, 100% { color: ${this.BLUE_COLOR}; }
                }
                @keyframes colorSwapBlue {
                  0%, 50%   { color: ${this.BLUE_COLOR}; }
                  51%, 100% { color: ${this.RED_COLOR}; }
                }
              `;
              document.head.appendChild(styleTag);

              red.style.animation  = `colorSwapRed ${this.COLOR_SWAP_SEC}s linear infinite`;
              blue.style.animation = `colorSwapBlue ${this.COLOR_SWAP_SEC}s linear infinite`;
              red.style.animationPlayState  = this.animacionPausada ? 'paused' : 'running';
              blue.style.animationPlayState = this.animacionPausada ? 'paused' : 'running';

              if (A > 0) {
                red.style.transform  = `translate(-50%, -50%) translateX(${ A }px)`;
                blue.style.transform = `translate(-50%, -50%) translateX(${ -A }px)`;
                red.style.willChange  = 'transform, color';
                blue.style.willChange = 'transform, color';
              }
            }

            // Visibility window
            this.scrollEndTimeout = setTimeout(() => {
              this.showVerticalScroll = false;
            }, this.scrollTimer * 1000);

            return; // skip vertical path
          }

          // ===== CASE 3: verticalSpeed > 0 (vertical path + optional zigzag) =====
          const duration = rawDuration; // no tiny fallback

          let keyframesRed = '';
          let keyframesBlue = '';
          let keyframesZBlue = '';
          let keyframesZRed = '';

          for (let i = 0; i <= 100; i += 1) {
            const progress = i / 100;

            // ✅ Bottom → top regardless of content height
            const startY = containerHeight;     // below viewport at t=0
            const endY   = -textHeight;         // above viewport at t=1
            const translateY = startY + (endY - startY) * progress;

            // time along vertical animation
            const t = progress * duration;

            // Horizontal
            let xRed = 0;
            let xBlue = 0;

            if (A > 0 && cross > 0) {
              const omega = (2 * Math.PI) / periodSec;
              xRed = A * Math.sin(omega * t);
              xBlue = -xRed;
            } else if (A > 0 && cross === 0) {
              xRed  = +A;  // static right
              xBlue = -A;  // static left
            }

            keyframesRed  += `${i}% { transform: translateY(${translateY}px) translateX(${xRed}px); }`;
            keyframesBlue += `${i}% { transform: translateY(${translateY}px) translateX(${xBlue}px); }`;

            // z-index swap per cross
            let zBlue = 1, zRed = 2;
            if (cross > 0) {
              const phase = ((t % periodSec) / periodSec);
              if (phase < 0.5) { zBlue = 2; zRed = 1; }
              else { zBlue = 1; zRed = 2; }
            }
            keyframesZBlue += `${i}% { z-index: ${zBlue}; }`;
            keyframesZRed  += `${i}% { z-index: ${zRed}; }`;
          }

          const styleTag = document.createElement('style');
          styleTag.id = styleId;
          styleTag.innerHTML = `
            ${sizingCss}
            @keyframes scrollFullCrossRed  { ${keyframesRed} }
            @keyframes scrollFullCrossBlue { ${keyframesBlue} }
            @keyframes swapZBlue { ${keyframesZBlue} }
            @keyframes swapZRed  { ${keyframesZRed} }
            /* Color swap (only when zigzagCycle === 0) */
            @keyframes colorSwapRed {
              0%, 50%   { color: ${this.RED_COLOR}; }
              51%, 100% { color: ${this.BLUE_COLOR}; }
            }
            @keyframes colorSwapBlue {
              0%, 50%   { color: ${this.BLUE_COLOR}; }
              51%, 100% { color: ${this.RED_COLOR}; }
            }
          `;
          document.head.appendChild(styleTag);

          // Create animated duplicates
          const redText = el.cloneNode(true) as HTMLElement;
          redText.classList.add('content-duplicate');
          redText.style.position = 'absolute';
          redText.style.top = '0';
          redText.style.left = '0';
          redText.style.pointerEvents = 'none';
          redText.style.willChange = doColorSwap ? 'transform, z-index, color' : 'transform, z-index';
          redText.style.color = this.RED_COLOR;

          const blueText = el.cloneNode(true) as HTMLElement;
          blueText.classList.add('content-duplicate');
          blueText.style.position = 'absolute';
          blueText.style.top = '0';
          blueText.style.left = '0';
          blueText.style.pointerEvents = 'none';
          blueText.style.willChange = doColorSwap ? 'transform, z-index, color' : 'transform, z-index';
          blueText.style.color = this.BLUE_COLOR;

          // set size vars on clones
          const fs = `${this.inputSize}px`;
          const lh = '1.35';
          redText.style.setProperty('--fs', fs);
          blueText.style.setProperty('--fs', fs);
          redText.style.setProperty('--lh', lh);
          blueText.style.setProperty('--lh', lh);

          redText.style.animation = `
            scrollFullCrossRed ${duration}s linear forwards,
            swapZRed ${duration}s steps(1, end) forwards
            ${doColorSwap ? `, colorSwapRed ${this.COLOR_SWAP_SEC}s linear infinite` : ``}
          `;
          redText.style.animationPlayState = this.animacionPausada ? 'paused' : 'running';

          blueText.style.animation = `
            scrollFullCrossBlue ${duration}s linear forwards,
            swapZBlue ${duration}s steps(1, end) forwards
            ${doColorSwap ? `, colorSwapBlue ${this.COLOR_SWAP_SEC}s linear infinite` : ``}
          `;
          blueText.style.animationPlayState = this.animacionPausada ? 'paused' : 'running';

          // Hide original and append clones
          el.style.visibility = 'hidden';
          parent.appendChild(redText);
          parent.appendChild(blueText);
        });

        // Visibility window still applies
        this.scrollEndTimeout = setTimeout(() => {
          this.showVerticalScroll = false;
        }, this.scrollTimer * 1000);
      }, 100);
    }, 50);
  }
onInputTextChanged(value: string) {
  this.inputText = value;
  const hasText = (value ?? '').trim().length > 0;

  if (hasText) {
    // Clear any previously selected file
    this.fileName = '';
    this.texto = ''; // optional: drop previously loaded file content
    if (this.fileInput?.nativeElement) {
      this.fileInput.nativeElement.value = '';
    }
  }
}

  // ---------- STYLES (unchanged getters) ----------
  get verticalStyle(): any {
    return {
      'animation-duration': `${this.verticalSpeed}s`,
      'animation-play-state': this.animacionPausada ? 'paused' : 'running',
      'font-size': `${this.inputSize}px`,
    };
  }

  get estiloTextoBlue(): any {
    return {
      animation: `moveRight ${this.inputSpeed}s infinite alternate linear`,
      fontSize: `${this.inputSize}px`,
      color: this.BLUE_COLOR,
      animationPlayState: this.animacionPausada ? 'paused' : 'running',
    };
  }

  get estiloTextoRed(): any {
    return {
      animation: `moveLeft ${this.inputSpeed}s infinite alternate linear`,
      fontSize: `${this.inputSize}px`,
      color: this.RED_COLOR,
      animationPlayState: this.animacionPausada ? 'paused' : 'running',
    };
  }

  // ---------- HELPERS ----------
  private normalizeImportedHtml(html: string): string {
    // strip inline font-size & replace <font> with <span> to avoid legacy sizes
    return html
      .replace(/font-size\s*:[^;"]+;?/gi, '')
      .replace(/<(\/?)font\b[^>]*>/gi, '<$1span>')
      .replace(/\sstyle="[^"]*font-size:[^";]+;?[^"]*"/gi, (m) =>
        m.replace(/font-size:[^;"]+;?/gi, '')
      );
  }

  private escapeHtml(text: string): string {
    return text
      .replace(/&/g, '&amp;')
      .replace(/</g, '&lt;')
      .replace(/>/g, '&gt;');
  }

  ngOnDestroy() {
    clearInterval(this.timerInterval);
    clearTimeout(this.scrollEndTimeout);
  }
}
