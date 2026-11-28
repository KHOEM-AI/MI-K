export interface CastItem { id: string; label: string; file: string; height: number }
export const CAST: CastItem[];
export const IMPORT_HEIGHT: number;
export const DEFAULT_SELECTION: string[];
export const MIN_BORROWED_TRACKS: number;
export function heightScale(current: number, target: number): number;
export function lineupPositions(count: number, spacing?: number): number[];
export function toggleId(selected: string[], id: string, order: string[]): string[];
export function stageSize(heights: number[], spacing?: number): { halfWidth: number; height: number };
export function fitStageDistance(stage: { halfWidth: number; height: number }, fovDeg: number, aspect: number): number;
export function clipPhase(index: number, duration: number): number;
export function pickDefaultClip(names: string[]): string | null;
export function castFromFile(fileName: string, taken?: string[]): { id: string; label: string };
export function nodeOfTrack(trackName: string): { node: string; prop: string };
export function retargetTracks(trackNames: string[], targetNodeNames: Iterable<string>): { index: number; name: string }[];
