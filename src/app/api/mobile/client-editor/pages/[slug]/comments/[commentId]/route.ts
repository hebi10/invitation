import { NextResponse } from 'next/server';

// Editor sessions do not prove ownership. Only the authenticated customer API can moderate.
export async function DELETE() {
  return NextResponse.json({ error: '소유 계정으로 로그인한 뒤 내 청첩장에서 방명록을 관리해 주세요.' }, { status: 403 });
}

export const POST = DELETE;
