/** A room nothing happens in, open to everyone, for tests. */
export const quietRoom = {
  muted: false,
  unread: 0,
  working: [] as string[],
  readerIds: null,
  writerIds: null,
  mayWrite: true,
  mayManage: true,
};
