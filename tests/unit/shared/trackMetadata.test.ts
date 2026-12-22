import { describe, expect, it } from 'vitest';
import {
  extractTrackMetadata,
  formatDurationSeconds,
  inferDominantArtistFromTracks,
  isValidMusicTrack,
  parseDurationToSeconds,
} from '@/shared/trackMetadata';

const track = (id: string, title: string, artist: string, duration = 200) => ({
  id,
  title,
  artist,
  duration,
  formattedDuration: '3:20',
  thumbnailUrl: '',
});

describe('trackMetadata', () => {
  it('parseDurationToSeconds aceita número, mm:ss e hh:mm:ss', () => {
    expect(parseDurationToSeconds(125.9)).toBe(125);
    expect(parseDurationToSeconds('3:20')).toBe(200);
    expect(parseDurationToSeconds('1:02:03')).toBe(3723);
    expect(parseDurationToSeconds('45')).toBe(45);
    expect(parseDurationToSeconds('a:b')).toBe(0);
    expect(parseDurationToSeconds(undefined)).toBe(0);
    expect(parseDurationToSeconds(-5)).toBe(0);
  });

  it('formatDurationSeconds', () => {
    expect(formatDurationSeconds(0)).toBe('0:00');
    expect(formatDurationSeconds(65)).toBe('1:05');
    expect(formatDurationSeconds(3723)).toBe('1:02:03');
  });

  it('extractTrackMetadata separa artista do título em canais de programa (COLORS)', () => {
    const meta = extractTrackMetadata("Leon Thomas - VIBES DON'T LIE | A COLORS SHOW", 'COLORS');
    expect(meta.primaryArtist).toBe('Leon Thomas');
    expect(meta.secondaryArtist).toBe('COLORS');
    expect(meta.cleanTitle).toBe("VIBES DON'T LIE");
  });

  it('extractTrackMetadata remove sufixos oficiais, Topic e VEVO', () => {
    expect(extractTrackMetadata('Song (Official Video)', 'Artist - Topic')).toEqual({
      primaryArtist: 'Artist',
      cleanTitle: 'Song',
    });
    expect(extractTrackMetadata('Hit [Lyric Video]', 'BandVEVO').primaryArtist).toBe('Band');
  });

  it('extractTrackMetadata trata sufixo só de versão como título', () => {
    const meta = extractTrackMetadata('Midnight - Radio Edit', 'DJ Test');
    expect(meta).toEqual({ primaryArtist: 'DJ Test', cleanTitle: 'Midnight' });
  });

  it('extractTrackMetadata remove feat. do artista principal', () => {
    const meta = extractTrackMetadata('Artist A feat. Artist B - Song', 'Artist A');
    expect(meta.primaryArtist).toBe('Artist A');
    expect(meta.cleanTitle).toBe('Song');
    expect(meta.secondaryArtist).toBeUndefined();
  });

  it('isValidMusicTrack filtra shorts, longos e não-musicais', () => {
    expect(isValidMusicTrack(track('1', 'Song', 'A', 30))).toBe(false);
    expect(isValidMusicTrack(track('1', 'Song', 'A', 30), { allowShort: true })).toBe(true);
    expect(isValidMusicTrack(track('1', 'Song', 'A', 7201))).toBe(false);
    expect(isValidMusicTrack(track('1', 'Clip #shorts', 'A'))).toBe(false);
    expect(isValidMusicTrack(track('1', 'POV: você acordou', 'A'))).toBe(false);
    expect(isValidMusicTrack(track('', 'Song', 'A'))).toBe(false);
    expect(isValidMusicTrack(track('1', '  ', 'A'))).toBe(false);
    expect(isValidMusicTrack(track('1', 'Song', 'A', 0))).toBe(true);
  });

  it('inferDominantArtistFromTracks conta upload de fã + Topic + VEVO', () => {
    const tracks = [
      track('a0', 'Avenged Sevenfold - Hail to the King', 'Avenged Sevenfold', 240),
      track('a1', 'Nightmare', 'Avenged Sevenfold - Topic', 240),
      track('a2', 'Avenged Sevenfold - Live In The LBC', 'TSTS', 240),
      track('a3', 'Afterlife', 'Avenged SevenfoldVEVO', 240),
      track('a4', 'Stanford University Campus Tour', 'Campus Vlog', 240),
    ];
    const inferred = inferDominantArtistFromTracks(tracks);
    expect(inferred?.name).toBe('Avenged Sevenfold');
    expect(inferred?.count).toBe(4);
    expect(inferred?.total).toBe(5);
  });

  it('inferDominantArtistFromTracks respeita a amostra de 12 e não reatribui "Outro - Artista"', () => {
    const capped = [
      ...Array.from({ length: 12 }, (_, i) => track(`h${i}`, `Unique Song ${i}`, `Unique Artist ${i}`)),
      ...Array.from({ length: 8 }, (_, i) => track(`l${i}`, `Late Hit ${i}`, 'Late Dominant Artist')),
    ];
    expect(inferDominantArtistFromTracks(capped)).toBeNull();

    const nonLive = [
      track('n1', 'Song 1', 'Target Band'),
      track('n2', 'Song 2', 'Target Band'),
      track('n3', 'Other Artist - Target Band', 'Other Artist'),
      track('n4', 'Unrelated 1', 'Singer A'),
      track('n5', 'Unrelated 2', 'Singer B'),
    ];
    expect(inferDominantArtistFromTracks(nonLive)).toBeNull();
  });

  it('inferDominantArtistFromTracks ignora artistas genéricos e listas vazias', () => {
    const generic = [
      track('g1', 'Track 1', 'Artista Desconhecido'),
      track('g2', 'Track 2', 'Artista Desconhecido'),
      track('g3', 'Track 3', 'Artista Desconhecido'),
      track('g4', 'Track 4', 'Various Artists'),
      track('g5', 'Track 5', 'Vários Artistas'),
    ];
    expect(inferDominantArtistFromTracks(generic)).toBeNull();
    expect(inferDominantArtistFromTracks([])).toBeNull();
  });
});
