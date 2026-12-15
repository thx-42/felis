/**
 * Replaces felis.app once it has quit, outside of it: an app cannot undo its own
 * replacement when the new one does not start (D-237). Everything comes by
 * environment; `swap` copies the data and swaps the app, `watch` waits for the new
 * one to say it works (`$WORK/started`), or puts the old one and its data back.
 */
export const replaceScript = `#!/bin/sh
PREVIOUS="$(dirname "$APP")/.felis-previous.app"
BACKUP="$DATA.before-update"
if [ "$APPIMAGE_UPDATE" = yes ]; then
  STAGE="$(dirname "$NEXT")"
  PREVIOUS="$STAGE/previous.AppImage"
fi

clean() {
  if [ "$APPIMAGE_UPDATE" = yes ]; then
    rm -f "$NEXT" "$PREVIOUS"
    rmdir "$STAGE"
  fi
}

outcome() {
  [ -d "$DATA" ] || return 0
  printf '{"version":"%s","from":"%s","at":"%s","ok":false,"noSpace":%s}' \\
    "$VERSION" "$FROM" "$(date -u +%Y-%m-%dT%H:%M:%SZ)" "$1" > "$DATA/update-outcome.json"
}

start() {
  [ "$REOPEN" = no ] && return 0
  if [ "$APPIMAGE_UPDATE" = yes ]; then
    set --
    [ "$REOPEN" = hidden ] && set -- --hidden
    "$APP" "$@" </dev/null >/dev/null 2>&1 &
    return
  fi
  if [ "$REOPEN" = hidden ]; then open -g -a "$APP" --args --hidden; else open -a "$APP"; fi
}

gone() {
  i=0
  while kill -0 "$1" 2>/dev/null && [ $i -lt 100 ]; do sleep 0.2; i=$((i + 1)); done
  ! kill -0 "$1" 2>/dev/null
}

swap() {
  gone "$OLD_PID" || exit 1
  rm -rf "$BACKUP" "$PREVIOUS" "$WORK/started" "$WORK/pid"
  if [ -d "$DATA" ]; then
    # A clone takes no room on APFS; elsewhere, a plain copy.
    cp -Rpc "$DATA" "$BACKUP" 2>/dev/null || { rm -rf "$BACKUP"; cp -Rp "$DATA" "$BACKUP"; } || {
      rm -rf "$BACKUP"; clean; outcome true; start; exit 1
    }
  fi
  if [ "$APPIMAGE_UPDATE" = yes ]; then
    if { ln "$APP" "$PREVIOUS" || cp -p "$APP" "$PREVIOUS"; } && mv -f "$NEXT" "$APP"; then return; fi
    rm -rf "$BACKUP"; clean; outcome false; start; exit 1
  fi
  mv "$APP" "$PREVIOUS" || { rm -rf "$BACKUP"; outcome false; start; exit 1; }
  mv "$NEXT" "$APP" || { mv "$PREVIOUS" "$APP"; rm -rf "$BACKUP"; outcome false; start; exit 1; }
}

undo() {
  if [ -f "$WORK/pid" ]; then
    pid="$(cat "$WORK/pid")"
    kill "$pid" 2>/dev/null; gone "$pid" || kill -9 "$pid" 2>/dev/null
  fi
  if [ "$APPIMAGE_UPDATE" = yes ]; then
    mv -f "$PREVIOUS" "$APP" || exit 1
    clean
  else
    rm -rf "$APP"; mv "$PREVIOUS" "$APP"
  fi
  if [ -d "$BACKUP" ]; then rm -rf "$DATA"; mv "$BACKUP" "$DATA"; fi
  outcome false
  [ "$REOPEN" = no ] && REOPEN=yes
  start
}

watch() {
  i=0
  while [ ! -f "$WORK/started" ]; do
    # It said it was there, and is not any more.
    if [ -f "$WORK/pid" ] && ! kill -0 "$(cat "$WORK/pid")" 2>/dev/null; then undo; return; fi
    [ $i -ge "$PATIENCE" ] && { undo; return; }
    sleep "\${TICK:-1}"; i=$((i + 1))
  done
  rm -rf "$PREVIOUS" "$BACKUP"
  clean
}

case "$1" in
  restart) swap; start; watch ;;
  quit) swap ;;
  watch) watch ;;
esac
[ "$1" = quit ] || rm -f "$WORK/replacement.json"
`;
