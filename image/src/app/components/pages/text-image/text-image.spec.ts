import { ComponentFixture, TestBed } from '@angular/core/testing';
import { POCKLY_SEO_CONFIG, POCKLY_TRANSLATIONS } from '@pockly/shared';
import { provideRouter } from '@angular/router';

import { TextImage } from './text-image';

describe('TextImage', () => {
  let component: TextImage;
  let fixture: ComponentFixture<TextImage>;

  beforeEach(async () => {
    await TestBed.configureTestingModule({
      imports: [TextImage],
      providers: [
        provideRouter([]),
        { provide: POCKLY_SEO_CONFIG, useValue: { baseUrl: '', ogImage: '', pageConfigs: {} } },
        { provide: POCKLY_TRANSLATIONS, useValue: { en: {}, es: {} } },
      ],
    }).compileComponents();

    fixture = TestBed.createComponent(TextImage);
    component = fixture.componentInstance;
    await fixture.whenStable();
  });

  it('should create', () => {
    expect(component).toBeTruthy();
  });
});
