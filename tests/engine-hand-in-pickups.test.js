'use strict';

const { test } = require('node:test');
const assert = require('node:assert/strict');
const { runAddon } = require('./helpers/lua');
const { TEST_PACK, TEST_SOURCE } = require('./helpers/packs');

// Reproduce #5055 with a normal quest completed between the pickup and the librarian.
function run({ mark = 'nil', handIn = '', setup = '', after = '' } = {}) {
	return runAddon({
		stubs: ['stub_world.lua'],
		addons: [{ name: 'Polestar', files: ['Core/Core.xml', 'Quests/QuestDB.lua'] }],
		before: `
			local w = stub.world
			w.addMap(1432, { name = "Loch Modan", c = 0, left = 1500, right = -1500, top = 500, bottom = -1500 })
			w.race, w.faction, w.class, w.level = "Human", "Alliance", "WARRIOR", 20
			w.moveTo(1432, 60, 50)
			w.complete({ 33 })`,
		script: `
			${TEST_PACK}
			${TEST_SOURCE}
			local w, Q, E = stub.world, Polestar.QuestDB, Polestar.Engine
			local fields = {}
			for i = 1, 20 do fields[i] = "" end
			fields[1], fields[12] = "'Library book", "{2,208860,1"
			Q.AddChunk("quests", 79093, 79093, "\\n79093\\t" .. table.concat(fields, ";") .. "\\n")
			Q.SetMeta({})
			assert(Q.Asks(79093, 208860), "fixture has the book objective")
			assert(Polestar.RegisterGuide({ id = "test/book", pack = "test", title = "The library", faction = "Alliance", minLevel = 1, maxLevel = 30, zone = 1432, steps = {
				{ title = "Pick up the book", goals = { { t = "collect", item = 208860, itemName = "Library book", map = 1432, x = 35, y = 49 } } },
				{ title = "A quest along the way", goals = { { t = "accept", quest = 33, title = "A quest along the way" }, { t = "turnin", quest = 33, title = "A quest along the way" } } },
				{ title = "The librarian", goals = { { t = "accept", quest = 79093, title = "Library book" }, { t = "turnin", quest = 79093, title = "Library book" ${handIn} } } },
				{ title = "Next", goals = { { t = "task", text = "Continue" } } },
			} }))
			Polestar.Set("behavior.skipGrey", false)
			Polestar.CharState().manual["test/book"] = { ["1:1"] = ${mark} }
			${setup}
			stub.login()
			assert(E.SetGuide("test/book"))
			local function snap()
				stub.advance(0.6)
				local m = Polestar.CharState().manual["test/book"] or {}
				emit({ step = E.GetStepIndex(), status = E.GetStepView(1).goals[1].status, mark = m["1:1"] or false })
			end
			snap()
			${after}`,
	}).emitted;
}

test('#5055: later quest progress cannot pass a missing book', () => {
	const [out] = run();
	assert.deepEqual(out, { step: 1, status: 'active', mark: false });
});

test('#5055: an old automatic mark reopens, while a player tick still completes the pickup', () => {
	const [automatic] = run({ mark: 'true' });
	assert.equal(automatic.step, 1);
	assert.equal(automatic.status, 'active');
	const [ticked] = run({ mark: '"tick"' });
	assert.equal(ticked.step, 3);
	assert.equal(ticked.status, 'done');
});

test('#5055: picking up the book advances, and handing it in keeps the pickup complete', () => {
	const [, inBags, handedIn] = run({ after: `
		w.addItem(208860)
		snap()
		w.turnIn(79093)
		w.removeItem(208860)
		snap()` });
	assert.equal(inBags.step, 3);
	assert.equal(inBags.status, 'done');
	assert.equal(inBags.mark, false);
	assert.equal(handedIn.step, 4);
	assert.equal(handedIn.status, 'done');
});

test('#5055: the pickup reopens if the book leaves the bags before the hand-in', () => {
	const [, inBags, lost] = run({ after: `
		w.addItem(208860)
		snap()
		w.removeItem(208860)
		snap()` });
	assert.equal(inBags.step, 3);
	assert.deepEqual(lost, { step: 1, status: 'active', mark: false });
});

test('#5055: a book already handed in stays complete on opening the guide', () => {
	const [out] = run({ setup: 'w.complete({ 79093 })' });
	assert.equal(out.step, 4);
	assert.equal(out.status, 'done');
});

test('#5055: a hand-in for another class does not make the pickup required', () => {
	const [out] = run({ handIn: ', only = { classes = { "MAGE" } }' });
	assert.equal(out.step, 3);
	assert.equal(out.mark, true, 'ordinary pickups may still pass behind quest progress');
});
