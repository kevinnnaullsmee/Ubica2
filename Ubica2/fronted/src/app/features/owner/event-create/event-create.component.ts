import { CommonModule } from '@angular/common';
import { Component, inject, signal } from '@angular/core';
import { FormBuilder, ReactiveFormsModule, Validators } from '@angular/forms';
import { CatalogsService } from '../../../core/services/catalogs.service';
import { EventsService } from '../../../core/services/events.service';
import { PlacesService } from '../../../core/services/places.service';

@Component({
  selector: 'app-event-create',
  standalone: true,
  imports: [CommonModule, ReactiveFormsModule],
  templateUrl: './event-create.component.html',
  styleUrl: './event-create.component.scss',
})
export class EventCreateComponent {
  private readonly fb = inject(FormBuilder);
  private readonly eventsService = inject(EventsService);
  private readonly placesService = inject(PlacesService);
  private readonly catalogsService = inject(CatalogsService);

  readonly places = signal<Array<{ id: string; name: string }>>([]);
  readonly categories = signal<Array<{ id: string; name: string }>>([]);
  readonly error = signal<string | null>(null);
  readonly info = signal<string | null>(null);

  readonly form = this.fb.nonNullable.group({
    placeId: ['', Validators.required],
    categoryId: [''],
    title: ['', [Validators.required, Validators.minLength(3)]],
    description: [''],
    dressCode: [''],
    minAge: [''],
    currency: ['COP'],
    priceFrom: [''],
    priceTo: [''],
    startTime: ['', Validators.required],
    endTime: [''],
    status: ['ACTIVE'],
    recurrenceWeekday: [''],
    specialDate: [''],
  });

  constructor() {
    this.placesService.list({ pageSize: 100 }).subscribe((response) => this.places.set(response.items));
    this.catalogsService.getEventCategories().subscribe((items) => this.categories.set(items));
  }

  submit(): void {
    if (this.form.invalid) {
      this.form.markAllAsTouched();
      return;
    }

    const values = this.form.getRawValue();
    const payload: any = {
      placeId: values.placeId,
      categoryId: values.categoryId || undefined,
      title: values.title,
      description: values.description || undefined,
      dressCode: values.dressCode || undefined,
      minAge: values.minAge ? Number(values.minAge) : undefined,
      currency: values.currency || 'COP',
      priceFrom: values.priceFrom ? Number(values.priceFrom) : undefined,
      priceTo: values.priceTo ? Number(values.priceTo) : undefined,
      startTime: values.startTime,
      endTime: values.endTime || undefined,
      status: values.status,
    };

    if (values.recurrenceWeekday !== '') {
      payload.recurrence = { weekday: Number(values.recurrenceWeekday) };
    }

    if (values.specialDate) {
      payload.specialDates = [
        {
          eventDate: values.specialDate,
          dateType: 'OCCURRENCE',
        },
      ];
    }

    this.eventsService.create(payload).subscribe({
      next: (event) => {
        this.info.set(`Evento creado: ${event.title}`);
        this.error.set(null);
      },
      error: (err) => this.error.set(err?.error?.message ?? 'No fue posible crear el evento.'),
    });
  }
}
