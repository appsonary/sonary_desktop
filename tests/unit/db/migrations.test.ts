import { describe, expect, it } from 'vitest';
import Dexie from 'dexie';
import { createSonaryDexie, FAVORITES_PLAYLIST_ID, SCHEMA_V1 } from '@/services/db/db';

describe('db versionamento (§6.12)', () => {
  it('v1 declara os índices compostos esperados', async () => {
    const db = createSonaryDexie('sonary-migrations-test');
    await db.open();
    const pt = db.table('playlist_tracks').schema;
    expect(pt.primKey.keyPath).toEqual(['playlistId', 'trackId']);
    expect(pt.indexes.map((i) => i.name)).toContain('[playlistId+position]');
    expect(db.table('download_queue').schema.indexes.map((i) => i.name)).toContain('[position+createdAt]');
    expect(await db.playlists.get(FAVORITES_PLAYLIST_ID)).toMatchObject({ isSystem: 1 });
    db.close();
    await Dexie.delete('sonary-migrations-test');
  });

  it('abrir um banco v1 existente preserva os dados', async () => {
    const name = 'sonary-upgrade-test';
    const v1 = new Dexie(name);
    v1.version(1).stores(SCHEMA_V1);
    await v1.open();
    await v1.table('app_settings').put({ key: 'search_history', value: '["a"]' });
    v1.close();
    const db = createSonaryDexie(name);
    await db.open();
    expect(await db.app_settings.get('search_history')).toMatchObject({ value: '["a"]' });
    expect(await db.playlists.get(FAVORITES_PLAYLIST_ID)).toBeTruthy();
    db.close();
    await Dexie.delete(name);
  });
});
