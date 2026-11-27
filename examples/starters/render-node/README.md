# Sealpixel starter: render-node

The smallest working use of `@sealpixel/render` on Node: it renders an edit log
on the original and prints the hash of the result. The same edit log renders to
the same bytes in every browser starter and here.

The renderer takes the original's bytes and the edit log, and returns the
rendered file. It loads no font or image itself, so the script reads the font
and passes its bytes. Put the same call inside your own route, function or job
worker.

```sh
npm install
npm start
```

Open on StackBlitz: https://stackblitz.com/github/9feet/sealpixel/tree/main/examples/starters/render-node
