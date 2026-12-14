#!/usr/bin/env bash
set -euo pipefail

UUID="blur-my-shell-plus@shakerbr"
REPO_DIR="$(cd "$(dirname "${BASH_SOURCE[0]}")" && pwd)"
EXT_DIR="$HOME/.local/share/gnome-shell/extensions/$UUID"
CONFLICTS=(
    "blur-my-shell@aunetx"
    "rounded-window-corners@ztrahmet.github.io"
    "compiz-windows-effect@hermes83.github.com"
    "compiz-alike-magic-lamp-effect@hermes83.github.com"
    "transparent-window-moving@noobsai.github.com"
)

INSTALL_GTK_CSS=false
UNINSTALL=false

for arg in "$@"; do
    case "$arg" in
        --gtk-css) INSTALL_GTK_CSS=true ;;
        --uninstall) UNINSTALL=true ;;
        -h|--help)
            cat <<EOF
Usage: ./install.sh [OPTIONS]

Options:
  --gtk-css    Also install optional GTK3/GTK4 transparent background CSS
               and grant Flatpak read-only access to gtk-3.0 / gtk-4.0
  --uninstall  Disable and remove $UUID
  -h, --help   Show this help message
EOF
            exit 0
            ;;
        *)
            echo "Unknown option: $arg" >&2
            exit 1
            ;;
    esac
done

if $UNINSTALL; then
    gnome-extensions disable "$UUID" 2>/dev/null || true
    rm -rf "$EXT_DIR"
    echo "Uninstalled $UUID. Log out and back in to complete removal."
    exit 0
fi

command -v glib-compile-schemas >/dev/null 2>&1 || {
    echo "ERROR: glib-compile-schemas not found. Install libglib2.0-bin / glib2." >&2
    exit 1
}

echo "Installing $UUID -> $EXT_DIR"
rm -rf "$EXT_DIR"
mkdir -p "$EXT_DIR"
cp -a "$REPO_DIR/src/." "$EXT_DIR/"
glib-compile-schemas --strict "$EXT_DIR/schemas/"

if command -v gnome-extensions >/dev/null 2>&1; then
    for ext in "${CONFLICTS[@]}"; do
        if gnome-extensions info "$ext" >/dev/null 2>&1; then
            echo "Disabling conflicting upstream extension: $ext"
            gnome-extensions disable "$ext" 2>/dev/null || true
        fi
    done
    gnome-extensions enable "$UUID" 2>/dev/null || true
fi

if $INSTALL_GTK_CSS; then
    echo "Installing optional GTK3/GTK4 transparent background CSS..."
    for ver in gtk-4.0 gtk-3.0; do
        mkdir -p "$HOME/.config/$ver"
        cp "$REPO_DIR/gtk-transparency/$ver/transparent_bg.css" "$HOME/.config/$ver/transparent_bg.css"
        if ! grep -q "transparent_bg.css" "$HOME/.config/$ver/gtk.css" 2>/dev/null; then
            printf "\n@import 'transparent_bg.css';\n" >> "$HOME/.config/$ver/gtk.css"
        fi
    done
    if command -v flatpak >/dev/null 2>&1; then
        flatpak override --user --filesystem=xdg-config/gtk-4.0:ro --filesystem=xdg-config/gtk-3.0:ro
    fi
fi

echo ""
echo "Done! On Wayland, log out and log back in to load $UUID."
echo "Preferences: gnome-extensions prefs $UUID"
