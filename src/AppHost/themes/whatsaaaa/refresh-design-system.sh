#!/bin/sh
# Copies the files this theme takes from the published @whatsaaaa/design-system package into
# login/resources/design-system/, and its favicon into login/resources/img/.
#
#   ./refresh-design-system.sh          the version in login/resources/design-system/VERSION
#   ./refresh-design-system.sh 1.10.0   another version, which it then records there
#
# It needs npm, and changes nothing else. Never edit the copied files by hand.
set -eu

here=$(cd "$(dirname "$0")" && pwd)
resources="$here/login/resources"
dest="$resources/design-system"
version="${1:-$(cat "$dest/VERSION")}"

work=$(mktemp -d)
trap 'rm -rf "$work"' EXIT
(cd "$work" && npm pack --silent "@whatsaaaa/design-system@$version" >/dev/null && tar -xzf ./*.tgz)
pkg="$work/package"

rm -rf "$dest"
mkdir -p "$dest/css" "$dest/fonts" "$dest/img" "$dest/licenses" "$resources/img"

# The tokens, the fonts with their licenses, and the icons the stylesheet draws as masks.
cp "$pkg/dist/tokens.css" "$pkg/dist/fonts.css" "$dest/"
cp "$pkg/dist/css/icons.css" "$dest/css/"
cp "$pkg"/dist/fonts/*.woff2 "$pkg"/dist/fonts/*.OFL.txt "$dest/fonts/"

# The mark for each theme, and the favicon Keycloak's page links to at img/favicon.ico.
cp "$pkg/assets/whatsaaaa/mark-on-dark.svg" "$pkg/assets/whatsaaaa/mark-on-light.svg" "$dest/img/"
cp "$pkg/assets/whatsaaaa/favicon.ico" "$resources/img/favicon.ico"

# The design system's license, MIT, and those of what it builds on.
cp "$pkg/LICENSE" "$dest/licenses/LICENSE"
cp "$pkg"/licenses/* "$dest/licenses/"

echo "$version" > "$dest/VERSION"
echo "Copied @whatsaaaa/design-system@$version into $dest"
