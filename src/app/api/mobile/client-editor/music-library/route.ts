import { NextResponse } from 'next/server';

import { INVITATION_MUSIC_LIBRARY } from '@/lib/musicLibrary';

export async function GET() {
  const bucket = process.env.NEXT_PUBLIC_FIREBASE_STORAGE_BUCKET?.trim();
  const categories = INVITATION_MUSIC_LIBRARY.map((category) => ({
    id: category.id,
    label: category.label,
    tracks: category.tracks.filter((track) => track.active).map((track) => ({
      id: track.id,
      categoryId: track.categoryId,
      title: track.title,
      artist: track.artist,
      storagePath: track.storagePath,
      ...(bucket && track.storagePath.startsWith('music/') ? {
        previewUrl: `https://firebasestorage.googleapis.com/v0/b/${encodeURIComponent(bucket)}/o/${encodeURIComponent(track.storagePath)}?alt=media`,
      } : {}),
      active: track.active,
    })),
  })).filter((category) => category.tracks.length > 0);

  return NextResponse.json({ categories });
}
