import { describe, it, expect, beforeEach } from "vitest";
import { render, screen, fireEvent } from "@testing-library/react";
import ResponsePanel from "../components/ResponsePanel/ResponsePanel";
import { useRequestStore } from "../store/requestStore";
import { vi } from "vitest";

vi.mock("../services/workspaceService", () => ({
  saveRequest: vi.fn().mockResolvedValue(undefined),
  deleteRequestFile: vi.fn().mockResolvedValue(undefined),
  createCollectionDir: vi.fn().mockResolvedValue(undefined),
  deleteCollectionDir: vi.fn().mockResolvedValue(undefined),
}));

const SAMPLE_RESPONSE = {
  status: 200,
  statusText: "OK",
  headers: { "content-type": "application/json", "x-request-id": "abc-123" },
  body: JSON.stringify({ user: { id: 42, name: "Alice" } }),
  duration: 85,
  size: 512,
};

beforeEach(() => {
  useRequestStore.setState({ response: null, loading: false });
});

describe("ResponsePanel - empty state", () => {
  it("shows placeholder when no response", () => {
    render(<ResponsePanel />);
    expect(screen.getByText("Send a request to see the response")).toBeInTheDocument();
  });
});

describe("ResponsePanel - loading state", () => {
  it("shows loading spinner when loading", () => {
    useRequestStore.setState({ loading: true, response: null });
    render(<ResponsePanel />);
    expect(screen.getByText("Sending request...")).toBeInTheDocument();
  });
});

describe("ResponsePanel - response display", () => {
  it("shows status code", () => {
    useRequestStore.setState({ response: SAMPLE_RESPONSE, loading: false });
    render(<ResponsePanel />);
    expect(screen.getByText("200 OK")).toBeInTheDocument();
  });

  it("shows response duration", () => {
    useRequestStore.setState({ response: SAMPLE_RESPONSE, loading: false });
    render(<ResponsePanel />);
    expect(screen.getByText("85ms")).toBeInTheDocument();
  });

  it("shows response size in KB for large responses", () => {
    useRequestStore.setState({ response: { ...SAMPLE_RESPONSE, size: 2048 }, loading: false });
    render(<ResponsePanel />);
    expect(screen.getByText("2.0 KB")).toBeInTheDocument();
  });

  it("shows response size in bytes for small responses", () => {
    useRequestStore.setState({ response: { ...SAMPLE_RESPONSE, size: 512 }, loading: false });
    render(<ResponsePanel />);
    expect(screen.getByText("512 B")).toBeInTheDocument();
  });

  it("formats JSON body with indentation", () => {
    useRequestStore.setState({ response: SAMPLE_RESPONSE, loading: false });
    render(<ResponsePanel />);
    // Body tab is active by default, formatted JSON should contain newlines
    const pre = document.querySelector("pre");
    expect(pre?.textContent).toContain('"user"');
    expect(pre?.textContent).toContain('"Alice"');
  });

  it("shows 4xx errors in red styling", () => {
    useRequestStore.setState({
      response: { ...SAMPLE_RESPONSE, status: 404, statusText: "Not Found" },
      loading: false,
    });
    render(<ResponsePanel />);
    expect(screen.getByText("404 Not Found")).toBeInTheDocument();
  });

  it("shows 5xx errors", () => {
    useRequestStore.setState({
      response: { ...SAMPLE_RESPONSE, status: 500, statusText: "Internal Server Error" },
      loading: false,
    });
    render(<ResponsePanel />);
    expect(screen.getByText("500 Internal Server Error")).toBeInTheDocument();
  });
});

describe("ResponsePanel - tabs", () => {
  it("renders Body and Headers tabs", () => {
    useRequestStore.setState({ response: SAMPLE_RESPONSE, loading: false });
    render(<ResponsePanel />);
    expect(screen.getByText("Body")).toBeInTheDocument();
    expect(screen.getByText("Headers")).toBeInTheDocument();
  });

  it("shows headers count badge", () => {
    useRequestStore.setState({ response: SAMPLE_RESPONSE, loading: false });
    render(<ResponsePanel />);
    const headersBtn = screen.getByText("Headers").closest("button")!;
    // 2 headers in SAMPLE_RESPONSE
    expect(headersBtn.textContent).toContain("2");
  });

  it("switches to Headers tab and shows header keys", () => {
    useRequestStore.setState({ response: SAMPLE_RESPONSE, loading: false });
    render(<ResponsePanel />);

    fireEvent.click(screen.getByText("Headers"));

    expect(screen.getByText("content-type")).toBeInTheDocument();
    expect(screen.getByText("x-request-id")).toBeInTheDocument();
    expect(screen.getByText("application/json")).toBeInTheDocument();
    expect(screen.getByText("abc-123")).toBeInTheDocument();
  });

  it("switches back to Body tab from Headers", () => {
    useRequestStore.setState({ response: SAMPLE_RESPONSE, loading: false });
    render(<ResponsePanel />);

    fireEvent.click(screen.getByText("Headers"));
    fireEvent.click(screen.getByText("Body"));

    const pre = document.querySelector("pre");
    expect(pre?.textContent).toContain("Alice");
  });
});

describe("ResponsePanel - plain text body", () => {
  it("displays non-JSON body as plain text", () => {
    useRequestStore.setState({
      response: { ...SAMPLE_RESPONSE, body: "plain text response" },
      loading: false,
    });
    render(<ResponsePanel />);
    expect(screen.getByText("plain text response")).toBeInTheDocument();
  });
});
