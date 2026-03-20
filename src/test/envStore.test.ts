import { describe, it, expect, beforeEach } from "vitest";
import { useEnvStore } from "../store/envStore";

// Reset store state between tests
beforeEach(() => {
  useEnvStore.setState({ environments: [], activeEnvId: null });
});

describe("envStore - environment management", () => {
  it("starts with no environments", () => {
    const { environments, activeEnvId } = useEnvStore.getState();
    expect(environments).toHaveLength(0);
    expect(activeEnvId).toBeNull();
  });

  it("addEnvironment creates a new environment", () => {
    useEnvStore.getState().addEnvironment("Production");
    const { environments } = useEnvStore.getState();
    expect(environments).toHaveLength(1);
    expect(environments[0].name).toBe("Production");
    expect(environments[0].variables).toHaveLength(0);
  });

  it("addEnvironment assigns a unique id", () => {
    useEnvStore.getState().addEnvironment("Dev");
    useEnvStore.getState().addEnvironment("Staging");
    const { environments } = useEnvStore.getState();
    expect(environments[0].id).not.toBe(environments[1].id);
  });

  it("deleteEnvironment removes the correct environment", () => {
    useEnvStore.getState().addEnvironment("Dev");
    useEnvStore.getState().addEnvironment("Prod");
    const id = useEnvStore.getState().environments[0].id;
    useEnvStore.getState().deleteEnvironment(id);
    const { environments } = useEnvStore.getState();
    expect(environments).toHaveLength(1);
    expect(environments[0].name).toBe("Prod");
  });

  it("deleteEnvironment clears activeEnvId if it was deleted", () => {
    useEnvStore.getState().addEnvironment("Dev");
    const id = useEnvStore.getState().environments[0].id;
    useEnvStore.getState().setActiveEnv(id);
    useEnvStore.getState().deleteEnvironment(id);
    expect(useEnvStore.getState().activeEnvId).toBeNull();
  });

  it("deleteEnvironment keeps activeEnvId if a different env was deleted", () => {
    useEnvStore.getState().addEnvironment("Dev");
    useEnvStore.getState().addEnvironment("Prod");
    const [dev, prod] = useEnvStore.getState().environments;
    useEnvStore.getState().setActiveEnv(prod.id);
    useEnvStore.getState().deleteEnvironment(dev.id);
    expect(useEnvStore.getState().activeEnvId).toBe(prod.id);
  });

  it("renameEnvironment updates the name", () => {
    useEnvStore.getState().addEnvironment("Dev");
    const id = useEnvStore.getState().environments[0].id;
    useEnvStore.getState().renameEnvironment(id, "Development");
    expect(useEnvStore.getState().environments[0].name).toBe("Development");
  });

  it("setActiveEnv sets the active environment", () => {
    useEnvStore.getState().addEnvironment("Dev");
    const id = useEnvStore.getState().environments[0].id;
    useEnvStore.getState().setActiveEnv(id);
    expect(useEnvStore.getState().activeEnvId).toBe(id);
  });

  it("setActiveEnv can set null to deactivate", () => {
    useEnvStore.getState().addEnvironment("Dev");
    const id = useEnvStore.getState().environments[0].id;
    useEnvStore.getState().setActiveEnv(id);
    useEnvStore.getState().setActiveEnv(null);
    expect(useEnvStore.getState().activeEnvId).toBeNull();
  });
});

describe("envStore - variable management", () => {
  it("updateVariable sets variables on an environment", () => {
    useEnvStore.getState().addEnvironment("Dev");
    const id = useEnvStore.getState().environments[0].id;
    useEnvStore.getState().updateVariable(id, [
      { key: "BASE_URL", value: "http://localhost:3000", enabled: true, secret: false },
    ]);
    const env = useEnvStore.getState().environments[0];
    expect(env.variables).toHaveLength(1);
    expect(env.variables[0].key).toBe("BASE_URL");
  });

  it("updateVariable only updates the targeted environment", () => {
    useEnvStore.getState().addEnvironment("Dev");
    useEnvStore.getState().addEnvironment("Prod");
    const [dev, prod] = useEnvStore.getState().environments;
    useEnvStore.getState().updateVariable(dev.id, [
      { key: "BASE_URL", value: "http://localhost", enabled: true, secret: false },
    ]);
    expect(useEnvStore.getState().environments.find((e) => e.id === prod.id)!.variables).toHaveLength(0);
  });
});

describe("envStore - resolve", () => {
  it("returns string unchanged when no active env", () => {
    const resolved = useEnvStore.getState().resolve("{{BASE_URL}}/api");
    expect(resolved).toBe("{{BASE_URL}}/api");
  });

  it("resolves single variable", () => {
    useEnvStore.getState().addEnvironment("Dev");
    const id = useEnvStore.getState().environments[0].id;
    useEnvStore.getState().updateVariable(id, [
      { key: "BASE_URL", value: "http://localhost:3000", enabled: true, secret: false },
    ]);
    useEnvStore.getState().setActiveEnv(id);
    expect(useEnvStore.getState().resolve("{{BASE_URL}}/api")).toBe("http://localhost:3000/api");
  });

  it("resolves multiple variables in one string", () => {
    useEnvStore.getState().addEnvironment("Dev");
    const id = useEnvStore.getState().environments[0].id;
    useEnvStore.getState().updateVariable(id, [
      { key: "HOST", value: "localhost", enabled: true, secret: false },
      { key: "PORT", value: "3000", enabled: true, secret: false },
    ]);
    useEnvStore.getState().setActiveEnv(id);
    expect(useEnvStore.getState().resolve("http://{{HOST}}:{{PORT}}/api")).toBe("http://localhost:3000/api");
  });

  it("leaves unresolved variables with {{key}} placeholder", () => {
    useEnvStore.getState().addEnvironment("Dev");
    const id = useEnvStore.getState().environments[0].id;
    useEnvStore.getState().setActiveEnv(id);
    expect(useEnvStore.getState().resolve("{{MISSING_VAR}}/path")).toBe("{{MISSING_VAR}}/path");
  });

  it("ignores disabled variables", () => {
    useEnvStore.getState().addEnvironment("Dev");
    const id = useEnvStore.getState().environments[0].id;
    useEnvStore.getState().updateVariable(id, [
      { key: "BASE_URL", value: "http://localhost", enabled: false, secret: false },
    ]);
    useEnvStore.getState().setActiveEnv(id);
    expect(useEnvStore.getState().resolve("{{BASE_URL}}/api")).toBe("{{BASE_URL}}/api");
  });

  it("returns plain string unchanged", () => {
    useEnvStore.getState().addEnvironment("Dev");
    const id = useEnvStore.getState().environments[0].id;
    useEnvStore.getState().setActiveEnv(id);
    expect(useEnvStore.getState().resolve("https://api.example.com")).toBe("https://api.example.com");
  });
});
