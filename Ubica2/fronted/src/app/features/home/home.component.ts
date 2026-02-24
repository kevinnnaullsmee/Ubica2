import { CommonModule } from '@angular/common';
import { Component, inject, signal } from '@angular/core';
import { FormBuilder, ReactiveFormsModule } from '@angular/forms';
import { RouterLink } from '@angular/router';
import { finalize } from 'rxjs/operators';
import { City, Place } from '../../core/models/api.models';
import { AnalyticsService } from '../../core/services/analytics.service';
import { AuthStoreService } from '../../core/services/auth-store.service';
import { CatalogsService } from '../../core/services/catalogs.service';
import { FavoritesService } from '../../core/services/favorites.service';
import { PlacesService } from '../../core/services/places.service';

@Component({
  selector: 'app-home',
  standalone: true,
  imports: [CommonModule, ReactiveFormsModule, RouterLink],
  templateUrl: './home.component.html',
  styleUrl: './home.component.scss',
})
export class HomeComponent {
  private readonly fb = inject(FormBuilder);
  private readonly catalogsService = inject(CatalogsService);
  private readonly placesService = inject(PlacesService);
  private readonly favoritesService = inject(FavoritesService);
  private readonly analyticsService = inject(AnalyticsService);
  readonly authStore = inject(AuthStoreService);

  readonly cities = signal<City[]>([]);
  readonly placeTypes = signal<Array<{ id: string; name: string }>>([]);
  readonly places = signal<Place[]>([]);
  readonly loading = signal(false);
  readonly error = signal<string | null>(null);
  readonly favoriteIds = signal<Set<string>>(new Set());

  readonly form = this.fb.nonNullable.group({
    search: '',
    cityId: '',
    placeTypeId: '',
    priceLevel: '',
    openNow: false,
    pageSize: 12,
  });

  constructor() {
    this.loadCatalogs();
    this.loadPlaces();
    if (this.authStore.hasRole('USER')) {
      this.loadFavorites();
    }
  }

  onFilter(): void {
    this.loadPlaces();
  }

  toggleFavorite(placeId: string): void {
    if (!this.authStore.isAuthenticated()) {
      this.error.set('Debes iniciar sesión para gestionar favoritos.');
      return;
    }

    const favorites = new Set(this.favoriteIds());
    const isFavorite = favorites.has(placeId);

    const request$ = isFavorite
      ? this.favoritesService.remove(placeId)
      : this.favoritesService.add(placeId);

    request$.subscribe({
      next: () => {
        if (isFavorite) {
          favorites.delete(placeId);
          this.analyticsService.create({ eventType: 'FAVORITE_REMOVE', placeId }).subscribe();
        } else {
          favorites.add(placeId);
          this.analyticsService.create({ eventType: 'FAVORITE_ADD', placeId }).subscribe();
        }

        this.favoriteIds.set(favorites);
      },
      error: (err) => this.error.set(err?.error?.message ?? 'No fue posible actualizar favoritos.'),
    });
  }

  private loadCatalogs(): void {
    this.catalogsService.getCities().subscribe((cities) => this.cities.set(cities));
    this.catalogsService.getPlaceTypes().subscribe((types) => this.placeTypes.set(types));
  }

  private loadPlaces(): void {
    this.loading.set(true);
    this.error.set(null);

    this.placesService
      .list(this.form.getRawValue())
      .pipe(finalize(() => this.loading.set(false)))
      .subscribe({
        next: (response) => this.places.set(response.items),
        error: (err) => this.error.set(err?.error?.message ?? 'No se pudo cargar lugares.'),
      });
  }

  private loadFavorites(): void {
    this.favoritesService.list().subscribe({
      next: (favorites) => this.favoriteIds.set(new Set(favorites.map((item) => item.placeId))),
    });
  }
}
