export type RiskLevel = 'low' | 'moderate' | 'high' | 'severe' | 'no_travel';

export const RISK_COLORS: Record<RiskLevel, string> = {
  low: '#16a34a',
  moderate: '#ca8a04',
  high: '#ea580c',
  severe: '#dc2626',
  no_travel: '#7f1d1d',
};

export const RISK_LABELS: Record<RiskLevel, string> = {
  low: 'Low',
  moderate: 'Moderate',
  high: 'High',
  severe: 'Severe',
  no_travel: 'No Travel',
};

export interface HealthResponse {
  status: string;
  service: string;
  mapbox_configured: boolean;
}

export interface GeocodeSuggestion {
  id: string;
  label: string;
  lat: number;
  lng: number;
}

export interface CoordinateInput {
  lat: number;
  lng: number;
  label: string;
}

export interface AnalyzeRoutesRequest {
  origin: CoordinateInput;
  destination: CoordinateInput;
  departure_time: string;
  load_weight_lbs: number;
  sampling_interval_miles: 10 | 25 | 50;
}

export interface CheckpointWeather {
  wind_speed_mph: number;
  rain_in_hr: number;
  snow_in_hr: number;
  temperature_f: number;
}

export interface CheckpointRisk {
  level: RiskLevel;
  label: string;
  severity: number;
  primary_hazard: string;
  reason: string;
}

export interface CheckpointData {
  index: number;
  distance_from_start_miles: number;
  lat: number;
  lng: number;
  estimated_arrival: string;
  forecast_available: boolean;
  forecast_time: string | null;
  weather: CheckpointWeather | null;
  risk: CheckpointRisk | null;
}

export interface RouteMetrics {
  low_miles: number;
  moderate_miles: number;
  high_miles: number;
  severe_miles: number;
  no_travel_miles: number;
  unknown_miles: number;
  average_risk: number;
}

export interface AnalyzedRoute {
  id: string;
  name: string;
  geometry: {
    type: 'LineString';
    coordinates: [number, number][];
  };
  distance_miles: number;
  duration_seconds: number;
  estimated_arrival: string;
  metrics: RouteMetrics;
  checkpoints: CheckpointData[];
}

export interface CorridorPoint {
  lat: number;
  lng: number;
  severities: number[];
  wind_mph: number[];
}

export interface CorridorForecast {
  hours: string[];
  points: CorridorPoint[];
}

export interface DepartureAdvice {
  recommended_offset_hours: number;
  recommended_departure_time: string;
  message: string;
}

export interface AnalyzeRoutesResponse {
  routes: AnalyzedRoute[];
  recommended_route_id: string | null;
  has_safe_route: boolean;
  recommendation_explanation: string;
  departure_advice: DepartureAdvice | null;
  departure_time: string;
  corridor_forecast: CorridorForecast;
  analysis_metadata: {
    sampling_interval_miles: number;
    load_weight_lbs: number;
    routes_returned: number;
    unique_weather_grid_points: number;
  };
}
