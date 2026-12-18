'use strict';

const test = require('node:test');
const { runAddon } = require('./helpers/lua');

test('a community Browse folder groups eligible chapters without changing guide identity', () => {
    runAddon({
        stubs: ['stub_world.lua'],
        addons: ['Polestar'],
        login: true,
        saved: { Polestar: 'PolestarDB={schema=1,settings={behavior={autoSelectGuide=false}}}' },
        script: `
local w = stub.world
w.faction, w.race, w.class = "Alliance", "Human", "WARRIOR"
assert(Polestar.RegisterPack({addon="PolestarPack_ZoneTest", id="zone-test", title="Zone Test", format=1, author="Test", version="1", license="MIT"}))
local function guide(id, title, first, last, faction)
    return {
        id = "zone-test/" .. id, pack = "zone-test", title = title, faction = faction or "Alliance",
        folder = "Story Only", category = "Leveling", minLevel = first, maxLevel = last,
        steps = {{ goals = {{t="level", level=12, text="Reach level 12"}} }},
    }
end
assert(Polestar.RegisterGuide(guide("first", "First visit", 3, 5)))
assert(Polestar.RegisterGuide(guide("second", "Second visit", 8, 11)))
assert(Polestar.RegisterGuide(guide("linked", "Another zone visit", 20, 30)))
assert(Polestar.RegisterGuide(guide("other", "Other faction", 1, 21, "Horde")))
local UI = Polestar.UI
local group = "pack:zone-test"
assert(UI.RegisterPackBrowseZones("zone-test", {
    folder = "Story Only",
    linkRelatedChapters = true,
    zone = function(id) return id == "zone-test/linked" and "Other Zone" or "Test Zone" end,
    stories = function(_, chapters)
        assert(chapters["zone-test/first"] and not chapters["zone-test/other"])
        return {["Test Zone"] = {
            {title="Primary Story", guides={"zone-test/first", "zone-test/linked"}, branches={{title="Test Branch"}}},
            {title="Linked Story", guides={"zone-test/linked"}},
        }}
    end,
}))
UI.ShowPicker()
local P = UI.Picker
P.SetCategory(group)
local rows = P.BrowseEntries("", group)
assert(#rows == 3 and rows[1].text == "Story Only")
local row = rows[2]
assert(row.kind == "zone" and row.title == "Test Zone" and #row.chapters == 3)
assert(row.minLevel == 3 and row.maxLevel == 11)
assert(row.chapters[3].guide.id == "zone-test/linked" and rows[3].chapters[1].guide.id == "zone-test/linked")
local original = Polestar.Engine.GetGuide()
P.Select(row.id)
assert(P.detail.stories[1].branches[1].title == "Test Branch")
P.LoadSelected()
assert(Polestar.Engine.GetGuide() == original)
assert(#P.BrowseEntries("primary story", group) == 2, "Unrelated zone matched the story query")
assert(P.BrowseEntries("Other Zone", group)[2].title == "Other Zone")
assert(#P.BrowseEntries("missing", group) == 0)
P.details.ZoneScroll.Chapters[1]:Click()
stub.advance(1)
assert(Polestar.Engine.GetGuide().id == "zone-test/first")
P.SetView("current")
assert(P.BrowseEntries("", "All")[2].guide.id == "zone-test/first")
`,
    });
});
