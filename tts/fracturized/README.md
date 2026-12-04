# FanOfIn deck import for Fracturized

This patch targets Global Lua from [Grand Archive TCG · Fracturized](https://steamcommunity.com/sharedfiles/filedetails/?id=3430736587), Workshop item 3430736587, save dated November 25, 2026, script version 1.182.

Export the Workshop item's Global script as `Global.lua` and run the following from its directory.

```sh
patch -p1 < /path/to/fanofin.patch
```

Load the patched script into Global in a local copy of the table. Paste a published `https://fanofin.site/decks/<slug>` link into the existing deck importer. The patch fetches the deck from the FanOfIn accounts API and sends Main, Material, Sideboard, and Song through Fracturized's existing spawn and snapshot functions.

The API uses these FanOfIn-hosted PNGs when Index has no usable art for the Song. It automatically prefers official art once Index supplies it.

- [Aiss Yustera](https://fanofin.site/images/spoilers/aiss-yustera.png)
- [Angel in Disguise](https://fanofin.site/images/spoilers/angel-in-disguise.png)
- [Chromatic](https://fanofin.site/images/spoilers/chromatic.png)
- [Let My Thunder Be Heard](https://fanofin.site/images/spoilers/let-my-thunder-be-heard.png)
- [Re:Spark](https://fanofin.site/images/spoilers/re-spark.png)
- [Skyward Requiem](https://fanofin.site/images/spoilers/skyward-requiem.png)

To check in TTS, import a published Casella deck with at least one Song. Verify the Song cards appear in the dedicated slot, stay separate in bag mode, and return to the Song slot after a game reset. A deck with a double-faced card should also offer its alternate state.
