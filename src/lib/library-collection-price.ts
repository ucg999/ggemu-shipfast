export const GUEST_LIBRARY_COLLECTION_PRICE = 0
export const MEMBER_LIBRARY_COLLECTION_PRICE = 0

export function libraryCollectionPrice(isMember: boolean) {
  return isMember ? MEMBER_LIBRARY_COLLECTION_PRICE : GUEST_LIBRARY_COLLECTION_PRICE
}

export function freeLibraryCopy(locale: string) {
  if (locale === 'en') return { label: 'Collect for free', open: 'Download for free', title: 'Collect this game for free?', message: 'Free for everyone. Your collection will still be recorded.' }
  if (locale === 'zh-TW') return { label: '免費收藏', open: '免費下載', title: '免費收藏此遊戲？', message: '所有人免費，收藏記錄照常保存。' }
  if (locale === 'ja') return { label: '無料で収集', open: '無料ダウンロード', title: '無料で収集しますか？', message: '誰でも無料です。収集記録は保存されます。' }
  return { label: '免费收藏', open: '免费下载', title: '免费收藏此游戏？', message: '所有人免费，收藏记录照常保存。' }
}
