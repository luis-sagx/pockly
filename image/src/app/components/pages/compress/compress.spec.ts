import { ComponentFixture, TestBed } from '@angular/core/testing';
import { POCKLY_SEO_CONFIG, POCKLY_TRANSLATIONS } from '@pockly/shared';
import { provideRouter } from '@angular/router';

import { Compress } from './compress';

describe('Compress', () => {
  let component: Compress;
  let fixture: ComponentFixture<Compress>;

  beforeEach(async () => {
    await TestBed.configureTestingModule({
      imports: [Compress],
      providers: [
        provideRouter([]),
        { provide: POCKLY_SEO_CONFIG, useValue: { baseUrl: '', ogImage: '', pageConfigs: {} } },
        { provide: POCKLY_TRANSLATIONS, useValue: { en: {}, es: {} } },
      ],
    }).compileComponents();

    fixture = TestBed.createComponent(Compress);
    component = fixture.componentInstance;
    await fixture.whenStable();
  });

  it('should create', () => {
    expect(component).toBeTruthy();
  });
});
