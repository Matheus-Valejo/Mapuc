import { layers, namedFlavor } from '@protomaps/basemaps';
import * as maplibregl from 'maplibre-gl';
import { LitElement, css, html, unsafeCSS } from 'lit';
import { customElement, property, state } from 'lit/decorators.js';
import { Protocol } from 'pmtiles';
import Fuse from 'fuse.js';
import type * as GeoJSON from 'geojson';
import { findRoute, distance } from './routing/router';
import type { Coordinate, WalkingRoute, Network } from './routing/router';
import walkingNetwork from './routing/network.json';
import mapLibreStyles from 'maplibre-gl/dist/maplibre-gl.css?inline';
import mapLibreWorkerUrl from 'maplibre-gl/dist/maplibre-gl-worker.mjs?worker&url';
import pinSvg from './assets/pin.svg?raw';

const pmtilesProtocol = new Protocol();
maplibregl.setWorkerUrl(mapLibreWorkerUrl);
maplibregl.addProtocol('pmtiles', pmtilesProtocol.tile);

const MAP_BOUNDS: maplibregl.LngLatBoundsLike = [
	[-43.235798, -22.982222],
	[-43.231003, -22.9773],
];

const WALKING_NETWORK: Network = {
	nodes: walkingNetwork.nodes.map(([lng, lat]) => [lng, lat]),
	edges: walkingNetwork.edges,
};

type PinProps = {
	tipo: string;
	predio: string;
	nome: string;
	descricao: string;
	imagem?: string;
	nivel?: number;
	andar?: number;
	sala?: number;
};

type Place = GeoJSON.Feature<GeoJSON.Point, PinProps>;
type LocationFix = Pick<GeolocationPosition, 'coords' | 'timestamp'>;

@customElement('puc-map')
export class PucMap extends LitElement {
	static styles = [
		unsafeCSS(mapLibreStyles),
		css`
		:host {
			width: 100%;
			height: 100dvh;
			min-height: 320px;
			box-sizing: border-box;
			display: grid;
			place-items: center;
			padding: 24px;
			background: #eef2f6;
			--puc-map-size: min(78vw, 78vh, 760px);
		}

		.map-frame {
			position: relative;
			width: var(--puc-map-size);
			height: var(--puc-map-size);
		}

		#map {
			width: 100%;
			height: 100%;
			border-radius: 16px;
			box-shadow: 0 16px 48px rgb(27 39 51 / 18%);
		}
		.pin { line-height: 0; cursor: pointer; }
		.pin svg {
			display: block;
			stroke: #000000;
			fill: #FF0000;
		}

		.search {
			position: absolute;
			top: 16px;
			left: 16px;
			z-index: 2;
			display: flex;
			align-items: center;
			width: 48px;
			height: 48px;
			max-width: calc(100% - 72px);
			overflow: hidden;
			border-radius: 24px;
			background: white;
			color: #243447;
			box-shadow: 0 3px 14px rgb(27 39 51 / 18%);
			transition: width 280ms cubic-bezier(0.22, 1, 0.36, 1);
		}

		.search.open { width: 320px; }
		.search:focus-within { outline: 2px solid #507c9b; outline-offset: 3px; }

		.search-button {
			flex: 0 0 48px;
			width: 48px;
			height: 48px;
			display: grid;
			place-items: center;
			padding: 0;
			border: 0;
			border-radius: 50%;
			background: transparent;
			color: inherit;
			cursor: pointer;
		}

		.search-button:hover { background: #f0f4f7; }
		.search-button:focus-visible { outline: 0; }
		.search-button svg { width: 21px; height: 21px; }

		.search-input {
			width: 100%;
			min-width: 0;
			padding: 0 16px 0 2px;
			border: 0;
			outline: 0;
			background: transparent;
			color: inherit;
			font: 16px/1.4 system-ui, sans-serif;
			opacity: 0;
			visibility: hidden;
			transition: opacity 180ms ease;
		}

		.search.open .search-input { opacity: 1; visibility: visible; }
		.search-input::placeholder { color: #687787; }

		.search-results {
			position: absolute;
			top: 72px;
			left: 16px;
			z-index: 4;
			box-sizing: border-box;
			width: 320px;
			max-width: calc(100% - 72px);
			margin: 0;
			padding: 8px 0;
			list-style: none;
			border-radius: 20px;
			background: white;
			color: #243447;
			box-shadow: 0 3px 14px rgb(27 39 51 / 18%);
			font: 15px/1.4 system-ui, sans-serif;
		}

		.search-results { max-height: calc(100% - 90px); overflow-y: auto; overscroll-behavior: contain; }
		.search-results li { padding: 0; }
		.search-results button {
			width: 100%; border: 0; background: transparent; color: inherit;
			text-align: left; font: inherit; cursor: pointer;

			display: flex;
			align-items: center;
			gap: 12px;
			padding: 12px 16px;
		}

		.search-results button:hover { background: #f0f4f7; }
		.search-results button:focus-visible, .route-actions button:focus-visible, .route-summary button:focus-visible {
			outline: 2px solid #507c9b; outline-offset: -3px;
		}
		.search-hint { padding: 10px 16px; margin: 0; font-size: 13px; }
		.route-actions { display: grid; gap: 10px; margin: 16px 0; }
		.route-actions button, .route-summary button {
			min-height: 44px; padding: 10px 12px; border: 1px solid #c6d3dd;
			border-radius: 10px; background: #f0f4f7; color: #243447;
			font: 14px/1.4 system-ui, sans-serif; cursor: pointer; text-align: left;
		}
		.route-actions button:hover, .route-summary button:hover { background: #dfeaf2; }
		.route-actions button:disabled { opacity: .55; cursor: wait; }
		.route-feedback { font-size: 14px; line-height: 1.5; }
		.route-summary {
			position: absolute; bottom: 34px; left: 12px; right: 12px;
			z-index: 2; box-sizing: border-box; max-height: calc(100% - 110px); overflow-y: auto;
			padding: 12px; border-radius: 12px; background: white; color: #243447;
			box-shadow: 0 3px 14px rgb(27 39 51 / 18%); font: 14px/1.4 system-ui, sans-serif;
		}
		.route-summary p { margin: 0 0 8px; }
		.route-summary small { display: block; margin-bottom: 8px; }
		.route-summary button { margin-right: 6px; }
		.route-summary details { margin-bottom: 8px; }
		.route-summary summary { cursor: pointer; }
		.route-endpoint { width: 16px; height: 16px; background: #1664b5; border: 3px solid white; border-radius: 50%; }
		.route-endpoint.destination { background: #b33b25; }
		.search-results svg { width: 24px; height: 24px; flex-shrink: 0; }

		.maplibregl-ctrl-top-right .maplibregl-ctrl + .maplibregl-ctrl {
			margin-top: 24px;
		}

		.maplibregl-ctrl-group:has(.maplibregl-ctrl-geolocate) {
			border-radius: 50%;
			box-shadow: 0 3px 14px rgb(27 39 51 / 18%);
		}

		.maplibregl-ctrl-group button.maplibregl-ctrl-geolocate {
			width: 44px;
			height: 44px;
			border-radius: 50%;
		}

		.maplibregl-ctrl-geolocate:focus-visible {
			outline: 2px solid #507c9b;
			outline-offset: 3px;
		}

		.location-status {
			position: absolute;
			left: 12px;
			right: 12px;
			bottom: 36px;
			z-index: 2;
			margin: 0;
			padding: 10px 12px;
			border-radius: 12px;
			background: white;
			color: #243447;
			box-shadow: 0 3px 14px rgb(27 39 51 / 18%);
			font: 14px/1.4 system-ui, sans-serif;
			pointer-events: none;
		}

		.location-status:empty { display: none; }

		.sidebar {
			position: absolute;
			top: 70px;
			left: 0;
			width: min(350px, 85%);
			max-height: calc(100% - 90px);
			box-sizing: border-box;
			overflow-y: auto;
			overscroll-behavior-y: contain;
			padding: 20px;
			margin: 10px;
			background: white;
			color: #243447;
			box-shadow: 2px 0 12px rgb(27 39 51 / 18%);
			z-index: 3;
			transform: translateX(-110%);
			visibility: hidden;
			transition: transform 300ms ease, visibility 300ms;
			font-family: system-ui, sans-serif;
		}

		.sidebar.open {
			transform: translateX(0);
			visibility: visible;
		}
		

		.sidebar-close {
			float: right;
			border: 0;
			background: transparent;
			font-size: 20px;
			cursor: pointer;
		}
		.sidebar-image {
			display: block;
			width: 100%;
			height: 200px;
			object-fit: cover;
			border-radius: 10px;
			margin-bottom: 15px;
		}
		.sidebar-row {
			display: flex;
			flex-direction: row;
			gap: 20px;
			margin-bottom: 15px;
		}

		.sidebar-info {
			flex: 1;
		}

		.sidebar-label {
			color: #888888;
			font-weight: 300;
			font-size: 14px;
		}
		.sidebar-label {
		color: #888888;
		font-weight: 300;
		font-size: 14px;
	}
		@media (prefers-reduced-motion: reduce) {
			.search, .search-input { transition: none; }
		}
	`,
	];

	private map?: maplibregl.Map;

	@state()
	private searchOpen = false;

	@state()
	private searchQuery = '';

	@state()
	private locationStatus = '';

	@state()
	private sidebarOpen = false;

	@state()
	private selectedPin: PinProps | null = null;

	private selectedPlace: Place | null = null;
	@state() private places: Place[] = [];
	@state() private choosingOrigin = false;
	@state() private routeBusy = false;
	@state() private routeMessage = '';
	@state() private route: WalkingRoute | null = null;
	@state() private routeDestination: Place | null = null;
	@state() private routeOriginName = '';
	private geolocate?: maplibregl.GeolocateControl;
	private locationMode: 'off' | 'active' | 'background' = 'off';
	private routeStartedLocation = false;
	private latestLocation?: LocationFix;
	private routeUsesLocation = false;
	private routeLocationTimeout?: ReturnType<typeof setTimeout>;
	private routeGeneration = 0;
	private lastRoutePosition?: Coordinate;
	private routeOrigin?: Coordinate;
	private routeMarkers: maplibregl.Marker[] = [];

	private clearRoute() {
		this.routeGeneration++;
		this.routeUsesLocation = false;
		clearTimeout(this.routeLocationTimeout);
		if (this.routeStartedLocation) {
			// A background control first returns to follow mode, then switches off.
			if (this.locationMode === 'background') this.geolocate?.trigger();
			if (this.locationMode !== 'off') this.geolocate?.trigger();
			this.map?.stop();
		}
		this.routeStartedLocation = false;
		this.lastRoutePosition = undefined;
		this.routeOrigin = undefined;
		this.route = null;
		this.routeDestination = null;
		this.routeBusy = false;
		this.routeMessage = '';
		this.choosingOrigin = false;
		this.routeMarkers.forEach(marker => marker.remove());
		this.routeMarkers = [];
		this.paintRoute();
		this.map?.setMaxBounds(MAP_BOUNDS);
	}

	private selectPlace(place: Place) {
		if (this.choosingOrigin && this.routeDestination) {
			this.choosingOrigin = false;
			this.searchOpen = false;
			this.calculateRoute(place.geometry.coordinates as Coordinate, place.properties.nome);
			return;
		}
		this.clearRoute();
		this.selectedPlace = place;
		this.selectedPin = place.properties;
		this.sidebarOpen = true;
		this.searchOpen = false;
	}

	private async chooseRouteOrigin() {
		if (!this.selectedPlace) return;
		this.clearRoute();
		this.routeDestination = this.selectedPlace;
		this.choosingOrigin = true;
		this.searchQuery = '';
		await this.openSearch();
	}

	private acceptLocation(position: LocationFix) {
		this.latestLocation = position;
		if (!this.routeUsesLocation) return;
		clearTimeout(this.routeLocationTimeout);
		this.routeBusy = false;
		if (position.coords.accuracy > 80) {
			this.routeMessage = 'Localização imprecisa. Aguardando um sinal melhor; você também pode escolher um lugar como origem.';
			return;
		}
		const point: Coordinate = [position.coords.longitude, position.coords.latitude];
		if (this.lastRoutePosition && this.route && distance(point, this.lastRoutePosition) < 10) {
			this.routeMessage = '';
			return;
		}
		if (this.calculateRoute(point, 'Sua localização', !this.route)) this.lastRoutePosition = point;
	}

	private startCurrentLocationRoute() {
		if (!this.selectedPlace) return;
		this.clearRoute();
		this.searchOpen = false;
		this.routeDestination = this.selectedPlace;
		if (!window.isSecureContext || !navigator.geolocation) {
			this.routeMessage = 'A localização exige HTTPS ou localhost e um navegador compatível.';
			return;
		}
		this.routeBusy = true;
		this.routeUsesLocation = true;
		this.routeMessage = 'Obtendo sua localização… Se solicitado, permita o acesso no navegador.';
		const generation = this.routeGeneration;
		this.routeLocationTimeout = setTimeout(() => {
			if (generation !== this.routeGeneration || !this.routeBusy) return;
			this.routeBusy = false;
			this.routeMessage = 'Ainda não recebemos sua localização. Confira a permissão do site e do dispositivo ou escolha um lugar como origem.';
		}, 16000);
		if (this.locationMode !== 'off') {
			// A watch may keep its last fix while stationary. Do not expire that
			// fix or start another watch: the map and route share this control.
			if (this.latestLocation) this.acceptLocation(this.latestLocation);
		} else {
			this.latestLocation = undefined;
			this.routeStartedLocation = true;
			if (!this.geolocate?.trigger()) {
				clearTimeout(this.routeLocationTimeout);
				this.routeBusy = false;
				this.routeStartedLocation = false;
				this.routeMessage = 'O controle de localização ainda não está pronto. Tente novamente.';
			}
		}
	}

	private calculateRoute(origin: Coordinate, name: string, fit = true): boolean {
		if (!this.routeDestination) return false;
		try {
			const bounds = maplibregl.LngLatBounds.convert(MAP_BOUNDS);
			if (!bounds.contains(origin)) throw new Error('Sua origem está fora da área do mapa. Escolha um lugar da PUC como ponto de partida.');
			this.route = findRoute(WALKING_NETWORK, origin, this.routeDestination.geometry.coordinates as Coordinate);
			this.routeOrigin = origin;
			this.routeOriginName = name;
			this.routeMessage = '';
			this.sidebarOpen = false;
			this.paintRoute();
			if (fit) this.fitRoute();
			return true;
		} catch (error) {
			this.routeMessage = error instanceof Error ? error.message : 'Não foi possível calcular a rota.';
			this.route = null;
			this.paintRoute();
			this.sidebarOpen = true;
			return false;
		}
	}

	private async fitRoute() {
		await this.updateComplete;
		if (!this.route || !this.map) return;
		// Hand the camera from GPS follow mode to the route overview. A zooming
		// fitBounds alone does not release MapLibre's location lock, so the next
		// GPS update would recenter on the user and overwrite this framing.
		this.map.stop();
		if (this.locationMode === 'active') {
			this.map.jumpTo({ center: this.map.getCenter() });
		}
		const bounds = new maplibregl.LngLatBounds();
		this.route.coordinates.forEach(point => bounds.extend(point));
		if (this.routeOrigin) bounds.extend(this.routeOrigin);
		if (this.routeDestination) bounds.extend(this.routeDestination.geometry.coordinates as Coordinate);
		const size = this.map.getContainer().clientHeight;
		const summaryHeight = this.renderRoot.querySelector('.route-summary')?.getBoundingClientRect().height ?? 160;
		// Leave camera room around the campus so the summary cannot force the
		// origin under the overlay. Route endpoints still require MAP_BOUNDS.
		this.map.setMaxBounds([[-43.238798, -22.985222], [-43.228003, -22.9743]]);
		this.map.fitBounds(bounds, { padding: { top: 70, bottom: Math.min(summaryHeight + 60, size - 130), left: 35, right: 60 }, maxZoom: 18, duration: 600 });
	}

	private paintRoute() {
		this.routeMarkers.forEach(marker => marker.remove());
		this.routeMarkers = [];
		if (!this.map || (!this.map.getSource('walking-route') && !this.map.isStyleLoaded())) return;
		const data: GeoJSON.FeatureCollection<GeoJSON.LineString> = {
			type: 'FeatureCollection', features: this.route ? [{ type: 'Feature', properties: { kind: 'path' }, geometry: { type: 'LineString', coordinates: this.route.coordinates } }] : [],
		};
		if (this.route && this.routeOrigin && this.routeDestination) {
			const path = this.route.coordinates;
			for (const coordinates of [[this.routeOrigin, path[0]], [path[path.length - 1], this.routeDestination.geometry.coordinates]]) {
				data.features.push({ type: 'Feature', properties: { kind: 'access' }, geometry: { type: 'LineString', coordinates } });
			}
		}
		const source = this.map.getSource('walking-route') as maplibregl.GeoJSONSource | undefined;
		if (source) source.setData(data);
		else {
			this.map.addSource('walking-route', { type: 'geojson', data });
			this.map.addLayer({ id: 'walking-route-outline', type: 'line', source: 'walking-route', filter: ['==', ['get', 'kind'], 'path'], layout: { 'line-cap': 'round', 'line-join': 'round' }, paint: { 'line-color': '#ffffff', 'line-width': 9 } });
			this.map.addLayer({ id: 'walking-route-line', type: 'line', source: 'walking-route', filter: ['==', ['get', 'kind'], 'path'], layout: { 'line-cap': 'round', 'line-join': 'round' }, paint: { 'line-color': '#1664b5', 'line-width': 5 } });
		}
		if (!this.map.getLayer('walking-route-access')) {
			this.map.addLayer({ id: 'walking-route-access', type: 'line', source: 'walking-route', filter: ['==', ['get', 'kind'], 'access'], paint: { 'line-color': '#1664b5', 'line-width': 3, 'line-dasharray': [1, 2] } });
		}
		if (this.route && this.routeOrigin && this.routeDestination) {
			[this.routeOrigin, this.routeDestination.geometry.coordinates as Coordinate].forEach((point, index) => {
				const element = document.createElement('div');
				element.className = `route-endpoint ${index ? 'destination' : ''}`;
				element.title = index ? `Destino: ${this.routeDestination?.properties.nome}` : `Origem: ${this.routeOriginName}`;
				this.routeMarkers.push(new maplibregl.Marker({ element }).setLngLat(point).addTo(this.map!));
			});
		}
	}

	connectedCallback() {
		super.connectedCallback();
		this.ownerDocument.addEventListener('pointerdown', this.handleOutsidePointer, true);
	}

	private handleOutsidePointer = (event: PointerEvent) => {
		const search = this.renderRoot.querySelector('.search');
		const results = this.renderRoot.querySelector('.search-results');
		const path = event.composedPath();
		if (this.searchOpen && search && !path.includes(search) && (!results || !path.includes(results))) {
			this.searchOpen = false;
			this.choosingOrigin = false;
		}
	};

	private async openSearch() {
		if (!this.searchOpen) this.searchQuery = '';
		this.searchOpen = true;
		await this.updateComplete;
		this.renderRoot.querySelector<HTMLInputElement>('.search-input')?.focus();
	}

	private handleSearchKeydown(event: KeyboardEvent) {
		if (event.key === 'Escape') {
			event.preventDefault();
			event.stopPropagation();
			this.searchOpen = false;
			this.choosingOrigin = false;
			this.renderRoot.querySelector<HTMLButtonElement>('.search-button')?.focus();
		}
	}

	@property({ attribute: 'archive-url' })
	archiveUrl = '';

	@property({ attribute: 'pins-url' })
	pinsUrl = '';

	private markers: { marker: maplibregl.Marker; nivel: number }[] = [];

	private static NIVEL_MIN_ZOOM: Record<number, number> = { 1: 0, 2: 17.5 };

	private updatePinVisibility = () => {
		const zoom = this.map?.getZoom() ?? 0;
		for (const { marker, nivel } of this.markers) {
			const minZoom = PucMap.NIVEL_MIN_ZOOM[nivel] ?? 0;
			marker.getElement().style.display = zoom >= minZoom ? '' : 'none';
		}
	};

	private fuse?: Fuse<GeoJSON.Feature<GeoJSON.Point, PinProps>>;

	searchPins(query: string, limit = 10) {
		if (!this.fuse || !query.trim()) return [];
		return this.fuse.search(query, { limit }).map((r) => r.item);
	}

	private async loadPins(url: string) {
		const res = await fetch(url);
		if (!res.ok) throw new Error(`pins: ${res.status} ${url}`);
		const data = (await res.json()) as GeoJSON.FeatureCollection<GeoJSON.Point, PinProps>;

		this.places = data.features;
		this.fuse = new Fuse(data.features, {
			keys: [
				{ name: 'properties.nome', weight: 3 },
				{ name: 'properties.predio', weight: 2 },
				{ name: 'properties.tipo', weight: 1 },
				{ name: 'properties.descricao', weight: 1 },
			],
			threshold: 0.35,
			ignoreDiacritics: true,
			ignoreLocation: true,
		});

		for (const feature of data.features) {
			if (feature.geometry?.type !== 'Point' || !this.map) continue;
			const [lng, lat] = feature.geometry.coordinates;
			const { nome, nivel = 1 } = feature.properties ?? ({} as PinProps);

			const el = document.createElement('div');
			el.className = 'pin';
			el.title = nome ?? '';
			el.innerHTML = el.innerHTML = `
    <div style="display: flex; flex-direction: column; align-items: center; gap: 4px;">
        ${pinSvg}
        <span>${nome}</span>
    	</div>
	`;

			// Abre o painel lateral ao clicar no marcador.
			el.addEventListener('click', () => {
				this.selectPlace(feature);
			});

			this.markers.push({
				nivel,
				marker: new maplibregl.Marker({ element: el, anchor: 'bottom', offset: [0, 1] })
					.setLngLat([lng, lat])
					.addTo(this.map),
			});
		}

		this.map?.on('zoom', this.updatePinVisibility);
		this.updatePinVisibility();
	}

	private renderSidebar() {
    return html`
        <aside
            class="sidebar ${this.sidebarOpen ? 'open' : ''}"
            aria-hidden=${!this.sidebarOpen}
        >
            <button
                class="sidebar-close"
                type="button"
                aria-label="Fechar painel"
                @click=${() => {
                    this.sidebarOpen = false;
                }}
            >×</button>
			
			
            ${this.selectedPin ? html`
			${this.selectedPin.imagem ? html`
                    <img
                        class="sidebar-image"
                        src=${this.selectedPin.imagem}
                      
                    />
                ` : ''}
				
                <h2>
                    ${this.selectedPin.nome}
				</h2>

                <div class="route-actions">
                    <button type="button" @click=${this.startCurrentLocationRoute} ?disabled=${this.routeBusy}>Começar rota a partir do local atual</button>
                    <button type="button" @click=${this.chooseRouteOrigin}>Começar rota a partir de um lugar</button>
                    ${this.routeDestination ? html`<button type="button" @click=${this.clearRoute}>Cancelar rota</button>` : ''}
                </div>
                <p class="route-feedback" role="status">${this.routeMessage}</p>
                <p class="sidebar-descricao">
				<span class="sidebar-label">Descrição:</span>
				<br>
                    ${this.selectedPin.descricao}
                </p>

                <p class="sidebar-predio">
                    <span class="sidebar-label">Prédio:</span>
					<br>
                    ${this.selectedPin.predio}
                </p>

                <p class="sidebar-tipo">
                    <span class="sidebar-label">Tipo:</span>
					<br>
                    ${this.selectedPin.tipo}
                </p>

                <div class="sidebar-row">

				<div class="sidebar-info">
					<span class="sidebar-label">Andar</span>
					<br>
					${this.selectedPin.andar ?? 'Não informado'}
				</div>

				<div class="sidebar-info">
					<span class="sidebar-label">Sala</span>
					<br>
					${this.selectedPin.nivel ?? 'Não informado'}
				</div>

			</div>
                

            ` : html`
                <h2>Informações do prédio</h2>
				
            `}
        </aside>
    `;
}

	render() {
		const results = (this.searchQuery.trim() ? this.searchPins(this.searchQuery) : this.places)
			.filter(place => !this.choosingOrigin || place !== this.routeDestination).slice(0, 10);
		return html`
			<div class="map-frame">
				<div id="map" aria-label="Map of PUC-Rio"></div>
				<div class="search ${this.searchOpen ? 'open' : ''}" role="search"
					@keydown=${this.handleSearchKeydown}>
					<button class="search-button" type="button" aria-label="Abrir pesquisa"
						aria-expanded=${this.searchOpen} aria-controls="map-search"
						@click=${this.openSearch}>
						<svg viewBox="0 0 24 24" fill="none" stroke="currentColor"
							stroke-width="2" stroke-linecap="round" aria-hidden="true">
							<circle cx="10.5" cy="10.5" r="6.5"></circle>
							<path d="m16 16 4.5 4.5"></path>
						</svg>
					</button>
					<input id="map-search" class="search-input" type="search"
						placeholder=${this.choosingOrigin ? "De onde você quer sair?" : "Pesquisar no mapa"} aria-label=${this.choosingOrigin ? "Pesquisar origem da rota" : "Pesquisar no mapa"}
						.value=${this.searchQuery}
						@input=${(event: Event) => { this.searchQuery = (event.target as HTMLInputElement).value; }}
						?disabled=${!this.searchOpen} />
				</div>
				${this.searchOpen ? html`
					<ul class="search-results" aria-label="Sugestões de lugares" aria-live="polite">
						${this.choosingOrigin ? html`<li><p class="search-hint">Escolha a origem para ir a <strong>${this.routeDestination?.properties.nome}</strong>.</p></li>` : ''}
						${results.length ? results.map(place => html`
							<li><button type="button" @click=${() => this.selectPlace(place)}>
								<svg viewBox="0 0 24 24" fill="none" stroke="currentColor"
									stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">
									<path d="M20 10c0 6-8 12-8 12S4 16 4 10a8 8 0 1 1 16 0Z"></path>
									<circle cx="12" cy="10" r="3"></circle>
								</svg>
								<span>${place.properties.nome}</span>
							</button></li>
						`) : html`<li><p class="search-hint">${this.places.length ? "Nenhum lugar encontrado." : "Carregando lugares…"}</p></li>`}
					</ul>
				` : ''}
				<p class="location-status" role="status" aria-live="polite" aria-atomic="true">${this.locationStatus}</p>
				${this.route ? html`
                    <section class="route-summary" aria-label="Rota a pé">
                        <p><strong>${this.routeOriginName} → ${this.routeDestination?.properties.nome}</strong></p>
                        <p>${Math.round(this.route.distance)} m de caminho · cerca de ${Math.max(1, Math.ceil(this.route.distance / 75))} min a pé</p>
                        <details><summary>Acessos aproximados</summary><small>Trechos pontilhados aproximam os pins ao caminho: ${Math.round(this.route.startOffset)} m na origem e ${Math.round(this.route.endOffset)} m no destino, fora da distância calculada. Entradas, andares e trechos internos não estão mapeados. Respeite portões e sinalização.${this.route.hasSteps ? ' Inclui escadas.' : ''}</small></details>
                        <p role="status">${this.routeMessage}</p>
                        <button type="button" @click=${this.fitRoute}>Ver trajeto</button>
                        <button type="button" @click=${this.clearRoute}>Encerrar rota</button>
                    </section>
                ` : ''}
                ${this.renderSidebar()}
			</div>
		`;
	}

	firstUpdated() {
		const archiveBaseUrl = new URL(import.meta.env.BASE_URL, window.location.origin);
		const archiveUrl =
			this.archiveUrl || new URL('puc-rio.pmtiles', archiveBaseUrl).toString();

		this.map = new maplibregl.Map({
			container: this.renderRoot.querySelector('#map') as HTMLElement,
			bounds: MAP_BOUNDS,
			fitBoundsOptions: { padding: 36, maxZoom: 17 },
			minZoom: 16,
			maxZoom: 20,
			maxBounds: MAP_BOUNDS,
			locale: {
				'GeolocateControl.FindMyLocation': 'Mostrar minha localização',
				'GeolocateControl.LocationNotAvailable': 'Localização indisponível: verifique a permissão do navegador',
			},
			style: {
				version: 8,
				glyphs: 'https://protomaps.github.io/basemaps-assets/fonts/{fontstack}/{range}.pbf',
				sprite: 'https://protomaps.github.io/basemaps-assets/sprites/v4/light',
				sources: {
					basemap: {
						type: 'vector',
						url: `pmtiles://${archiveUrl}`,
						attribution:
							'<a href="https://www.openstreetmap.org/copyright">© OpenStreetMap contributors</a>',
					},
				},
				layers: layers(
					'basemap',
					{ ...namedFlavor('light'), pois: undefined },
					{ lang: 'pt' },
				),
			},
		});

		this.map.on('load', () => this.paintRoute());
		const pinsUrl = this.pinsUrl || new URL('pins.geojson', archiveBaseUrl).toString();
		this.loadPins(pinsUrl).catch((err) => console.error(err));
		this.map.addControl(new maplibregl.NavigationControl(), 'top-right');

		// The browser is asked for permission only when the user activates this control.
		const geolocate = this.geolocate = new maplibregl.GeolocateControl({
			positionOptions: { enableHighAccuracy: true, maximumAge: 0, timeout: 15000 },
			trackUserLocation: true,
			showUserLocation: true,
			showAccuracyCircle: true,
			fitBoundsOptions: { maxZoom: 18, duration: 600 },
		});
		geolocate.on('trackuserlocationstart', () => {
			this.locationMode = 'active';
			this.locationStatus = 'Buscando sua localização… Autorize o acesso no navegador.';
		});
		geolocate.on('geolocate', (position) => {
			this.locationStatus = '';
			this.acceptLocation(position);
		});
		geolocate.on('outofmaxbounds', (position) => {
			this.locationStatus = 'Sua localização está fora da área deste mapa da PUC-Rio.';
			this.acceptLocation(position);
		});
		geolocate.on('error', (event) => {
			if (event.code === 1) {
				this.latestLocation = undefined;
				this.locationMode = 'off';
			}
			this.locationStatus = event.code === 1
				? 'Acesso à localização negado. Permita o acesso nas configurações do site e recarregue a página.'
				: event.code === 3
					? 'A localização está demorando. Verifique o GPS e a conexão; continuaremos tentando.'
					: 'Não foi possível obter sua localização. Verifique se a localização do dispositivo está ativada.';
			if (this.routeUsesLocation) {
				clearTimeout(this.routeLocationTimeout);
				this.routeBusy = false;
				this.routeMessage = this.locationStatus;
				if (event.code === 1) this.routeUsesLocation = false;
			}
		});
		geolocate.on('trackuserlocationend', () => {
			this.locationMode = 'off';
			this.locationStatus = '';
			// MapLibre fires lostfocus immediately after end when panning; that
			// keeps the watch alive. A real switch-off must stop route tracking.
			queueMicrotask(() => {
				if (this.locationMode !== 'off') return;
				this.latestLocation = undefined;
				if (this.routeUsesLocation) {
					this.routeUsesLocation = false;
					this.routeBusy = false;
					clearTimeout(this.routeLocationTimeout);
					this.routeMessage = 'Acompanhamento de localização desativado. Inicie a rota novamente para atualizar sua posição.';
				}
			});
		});
		geolocate.on('userlocationlostfocus', () => {
			this.locationMode = 'background';
		});
		geolocate.on('userlocationfocus', () => {
			this.locationStatus = '';
		});
		this.map.addControl(geolocate, 'top-right');
		if (!window.isSecureContext || !navigator.geolocation) {
			this.locationStatus = 'Localização indisponível. Abra o mapa em HTTPS e use um navegador com suporte à localização.';
		}
	}


	disconnectedCallback() {
		this.clearRoute();
		this.ownerDocument.removeEventListener('pointerdown', this.handleOutsidePointer, true);
		super.disconnectedCallback();
		this.markers.forEach((m) => m.marker.remove());
		this.markers = [];
		this.map?.remove();
		this.map = undefined;
	}
}
