import { Component, inject, computed } from '@angular/core';
import { OutputBox, InputBox, LanguageService, ToolContent, convertTextCase } from '@pockly/shared';
import { TOOL_CONTENT } from '../../../../config/text-tool-content';
import type { TextToolTranslations } from '../../../../text-translations';
import { FaIconComponent } from '@fortawesome/angular-fontawesome';
import {
  faExclamationTriangle,
  faArrowUpAZ,
  faArrowDownAZ,
  faA,
  faTrash,
} from '@fortawesome/free-solid-svg-icons';

@Component({
  selector: 'app-text-case-tool',
  standalone: true,
  imports: [OutputBox, InputBox, FaIconComponent, ToolContent],
  templateUrl: './text-case-tool.html',
  styleUrl: './text-case-tool.css',
})
export class TextCaseTool {
  readonly faExclamationTriangle = faExclamationTriangle;
  readonly faArrowUpAZ = faArrowUpAZ;
  readonly faArrowDownAZ = faArrowDownAZ;
  readonly faA = faA;
  readonly faTrash = faTrash;

  private languageService = inject(LanguageService);

  t = computed(() => this.languageService.getTranslations() as unknown as TextToolTranslations);

  content = computed(() => TOOL_CONTENT[this.languageService.language()].textCase);

  inputText = '';
  outputText = '';
  hasError = false;

  toUpper() {
    if (this.verifyInput()) this.outputText = convertTextCase(this.inputText, 'uppercase');
  }

  toLower() {
    if (this.verifyInput()) this.outputText = convertTextCase(this.inputText, 'lowercase');
  }

  toCapital() {
    if (this.verifyInput()) {
      this.outputText = convertTextCase(this.inputText, 'title');
    }
  }

  verifyInput(): boolean {
    if (/[a-zA-Z]/.test(this.inputText)) {
      this.hasError = false;
      return true;
    } else {
      this.hasError = true;
      this.outputText = '';
      return false;
    }
  }

  clear() {
    this.inputText = '';
    this.outputText = '';
    this.hasError = false;
  }
}
