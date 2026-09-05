# AGENTS.md

Dies ist ein Monorepo eines Podcastclients. In server/ und client/ finden sich die Serverbestandteile, in android/ die Android App.

Ein wichiger Bestandteil ist der Sync zwischen Server und Androidclient.

Wenn du Änderungen am Androidclient machst, builde direkt die releaseversion und installiere falls Handy verbunden, direkt.

Wenn du Änderungen am Server machst, frage, ob du die laut docker-compose-deploy wichtigen files an fabisserver:/home/fabi/podsi via scp schicken sollst. 

Halte die Komplexität niedrig. 
