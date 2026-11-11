const request = require("supertest");
const mongoose = require("mongoose");

jest.setTimeout(20000);

const { Course } = require("../src/models");
const { signTestToken } = (() => {
  const jwt = require("jsonwebtoken");
  return { signTestToken: (id) => jwt.sign({ sub: id }, require("../src/auth/security").JWT_SECRET) };
})();

describe("upload validation", () => {
  afterAll(async () => {
    await mongoose.disconnect();
  });

  test("rejects unsupported file types before touching the database", async () => {
    const app = require("../server");
    const { User } = require("../src/models");
    const userId = new mongoose.Types.ObjectId().toString();
    const origFindById = User.findById;
    User.findById = () => ({ catch: async () => ({ _id: userId }), then: (r) => r({ _id: userId }) });
    const origFindOne = Course.findOne;
    Course.findOne = () => ({ catch: async () => ({ _id: "c1" }) });

    const res = await request(app)
      .post("/api/v1/ingestion/courses/abc/upload")
      .set("Authorization", `Bearer ${signTestToken(userId)}`)
      .field("doc_type", "notes")
      .attach("files", Buffer.from("MZ..."), "malware.exe");

    User.findById = origFindById;
    Course.findOne = origFindOne;

    expect(res.status).toBe(400);
    expect(res.body.detail).toMatch(/Unsupported file type/);
  });
});
