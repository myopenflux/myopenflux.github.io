# MyOpenFlux — Reference player queue
Pure reference model, NOT a working media player. No network or provider SDK. Run: node --test player-model.test.mjs (Node 24 used for tests).
See SPECIFICATION.md, especially limitations and production acceptance tests. Production effect runner must serialize dispose/mount, cancel stale tasks, manage latest intent, respect provider restrictions and run browser tests. No code publication/deployment has occurred.
