#!/bin/sh
# General installer; explicit --profile overrides the standard default.
set -eu
src=$(CDPATH='' cd -- "$(dirname -- "$0")" && pwd)
exec sh "$src/install-pi3.sh" --profile standard "$@"
