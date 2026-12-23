#!/bin/zsh
# Starts only the local server from the folder beside this file.
cd -- "${0:A:h}" || exit 1
base=http://127.0.0.1:8765
function cellscope_ready {
  /usr/bin/curl --noproxy '*' --max-time 2 -fsS "$base/" 2>/dev/null | /usr/bin/grep -q '<title>CellScope'
}
if cellscope_ready; then
  /usr/bin/open "$base/"
  exit 0
fi
echo "Opening CellScope on this Mac. Leave this window open during analysis."
echo "Press Control-C to stop the local server when you finish."
(
  for i in {1..50}; do
    if cellscope_ready; then
      /usr/bin/open "$base/"
      exit 0
    fi
    /bin/sleep 0.2
  done
  echo "Could not open CellScope. Check that port 8765 is free."
) &
exec /usr/bin/python3 server.py 8765
