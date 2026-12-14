# xtratiler

Rasterkachel-Renderer für [ldproxy](https://github.com/interactive-instruments/ldproxy).

## Umfang

_xtratiler_ ist ein Zubehör für _ldproxy_. Es durchsucht die _ldproxy_ Job-Queue nach Rasterkachel-Jobs. Wenn ein Job gefunden wird, rendert es Rasterkacheln aus bereits vorhandenen Vektorkacheln und einem gegebenen MapLibre Style. Die gerenderten Rasterkacheln werden im _ldproxy_ Store abgelegt und dann von _ldproxy_ veröffentlicht.

### Limitierungen

- Aktuell werden nur Stores vom Typ `FS` unterstützt (siehe [ldproxy Dokumentation](https://docs.ldproxy.net/de/application/20-configuration/10-store-new.html#source-types)).
- Aktuell werden nur Tile-Caches vom Typ `DYNAMIC` unterstützt (siehe [ldproxy Dokumentation](https://docs.ldproxy.net/de/providers/tile/10-features.html#cache)).

## Voraussetzungen

Eine _ldproxy_ Instanz mit mindestens einem Tile-Provider mit einem konfigurierten Raster-Tileset wird benötigt, siehe `rasterTilesets` in der [ldproxy Dokumentation](https://docs.ldproxy.net/de/providers/tile/10-features.html).

Port `7081` der _ldproxy_ Instanz muss für _xtratiler_ zugänglich sein und sowohl _ldproxy_ als auch _xtratiler_ benötigen Zugriff auf denselben Store.

## Installation

Hier ist ein Beispiel für eine `docker-compose.yml`, die sowohl _ldproxy_ als auch _xtratiler_ installiert:

```yml
services:
  ldproxy:
    image: iide/ldproxy:latest
    restart: always
    ports:
      - "7080:7080"
    volumes:
      - /path/to/store:/data

  xtratiler:
    image: ghcr.io/ldproxy/xtratiler:latest
    restart: always
    command: agent -q http://ldproxy:7081 -c 32 -r 2
    volumes:
      - /path/to/store:/store
```

Beachten Sie, dass beide Container das gleiche Store-Verzeichnis einbinden und dass _xtratiler_ auf Port `7081` des _ldproxy_ Containers über das private Docker-Netzwerk zugreift, dieser muss nicht veröffentlicht werden.

### Redis Job-Queue

Wenn ldproxy seine Job-Queue über Redis teilt, kann _xtratiler_ die Jobs stattdessen von dort holen, mit einer `redis://` (oder `rediss://` für TLS) Queue-URL. Der Cluster-Name muss dem in ldproxy konfigurierten entsprechen, das Passwort wird aus einer Datei oder aus `XTRATILER_REDIS_PASSWORD` gelesen:

```yml
  xtratiler:
    image: ghcr.io/ldproxy/xtratiler:latest
    restart: always
    command: agent -q redis://redis:6379 --queue-cluster my-cluster -c 32 -r 2
    environment:
      XTRATILER_REDIS_PASSWORD: secret
    volumes:
      - /path/to/store:/store
```

Das Store-Verzeichnis wird weiterhin benötigt. Cluster, Datenbanken und TLS sind in der [Befehlsreferenz](../COMMANDS.md#agent) beschrieben.
