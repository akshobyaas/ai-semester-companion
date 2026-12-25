const request = require("supertest");
const mongoose = require("mongoose");

jest.setTimeout(20000);

/**
 * Opening a lesson for the first time generates its content and records
 * progress. Two requests can arrive together (a double click, two tabs, React
 * StrictMode in development) and both must succeed. Models are mocked with
 * the two failures MongoDB really gives in that case: a version conflict on
 * the second save, and a duplicate key on the second insert.
 */

const { User, Course, Unit, Topic, UserProgress } = require("../src/models");
const { createAccessToken } = require("../src/auth/security");
const { agentRuntime } = require("../src/agents");

const oid = () => new mongoose.Types.ObjectId();

describe("GET /learning/topics/:topicId", () => {
  const me = { _id: oid(), email: "me@example.com" };
  const auth = { Authorization: `Bearer ${createAccessToken({ sub: me._id.toString() })}` };
  const course = { _id: oid(), userId: me._id };
  const unit = { _id: oid(), courseId: course._id };
  const topicId = oid();

  let app;
  let storedTopic;
  let storedProgress;

  beforeAll(() => {
    app = require("../server");
  });

  beforeEach(() => {
    storedTopic = { version: 0, content: null };
    storedProgress = null;

    jest.spyOn(User, "findById").mockResolvedValue(me);
    jest.spyOn(Course, "findOne").mockResolvedValue(course);
    jest.spyOn(Unit, "findById").mockResolvedValue(unit);

    jest.spyOn(Topic, "findById").mockImplementation(async () => {
      const readVersion = storedTopic.version;
      const doc = new Topic({ _id: topicId, unitId: unit._id, title: "Threads", content: storedTopic.content });
      doc.save = async () => {
        if (storedTopic.version !== readVersion) throw new mongoose.Error.VersionError(doc, readVersion, ["keyPoints"]);
        storedTopic = { version: readVersion + 1, content: doc.content };
      };
      return doc;
    });
    jest.spyOn(Topic, "updateOne").mockImplementation(async (_filter, update) => {
      storedTopic = { version: storedTopic.version, content: update.$set.content };
      return { matchedCount: 1 };
    });

    jest.spyOn(UserProgress, "findOne").mockImplementation(async () => {
      return storedProgress && { ...storedProgress, save: async () => {} };
    });
    jest.spyOn(UserProgress, "create").mockImplementation(async (doc) => {
      if (storedProgress) throw Object.assign(new Error("E11000 duplicate key"), { code: 11000 });
      storedProgress = doc;
    });
    jest.spyOn(UserProgress, "updateOne").mockImplementation(async (_filter, update, options = {}) => {
      if (!storedProgress && !options.upsert) return { matchedCount: 0 };
      const matchedCount = storedProgress ? 1 : 0;
      storedProgress = { ...storedProgress, ...update.$set };
      return { matchedCount };
    });

    // Both requests reach the save step before either one finishes.
    let waiting = [];
    jest.spyOn(agentRuntime.getAgent("teaching_agent"), "run").mockImplementation(async () => {
      await new Promise((resolve) => {
        waiting.push(resolve);
        if (waiting.length === 2) waiting.forEach((release) => release());
      });
      return { success: true, data: { explanation: "A thread is...", key_points: ["shared memory"] } };
    });
  });

  afterEach(() => jest.restoreAllMocks());

  test("two simultaneous first views both get the lesson", async () => {
    const open = () => request(app).get(`/api/v1/learning/topics/${topicId}`).set(auth);

    const responses = await Promise.all([open(), open()]);

    expect(responses.map((r) => r.status)).toEqual([200, 200]);
    expect(responses.map((r) => r.body.content)).toEqual(["A thread is...", "A thread is..."]);
    expect(responses[0].body.key_points).toEqual(["shared memory"]);
    expect(storedTopic.content).toBe("A thread is...");
    expect(storedProgress.status).toBe("in_progress");
  });
});
