# maxroll planner fixtures

Made-up planner replies in the shape `planners.maxroll.gg/profiles/load/<game>/<id>` returns (see `research/maxroll-planner-format.md`): a wrapper whose `data` is a JSON string. Node ids are real GGG passive ids from the research samples; names and builds are invented.

- `poe2-planner.json`: three PoE2 profiles (stages). "Mapping" has three passive variants (loadouts), with `remove`, `{id, set}` weapon-set nodes and attribute choices; one profile is hidden.
- `poe1-embeds.json`: a PoE1 guide-embed document with a passives embed (two variants, one with a mastery) and an ascendancy embed.
