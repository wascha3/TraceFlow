import { describe, it, expect, beforeEach } from "vitest";
import { render, screen, fireEvent } from "@testing-library/react";
import ConsolePanel from "../components/ConsolePanel/ConsolePanel";
import { useConsoleStore } from "../store/consoleStore";

beforeEach(() => {
  useConsoleStore.setState({ logs: [], open: true });
});

function addLog(level: "info" | "success" | "warn" | "error" | "trace" | "debug", message: string) {
  useConsoleStore.getState().log(level, message);
}

describe("ConsolePanel - empty state", () => {
  it("shows 'No logs yet' when empty", () => {
    render(<ConsolePanel />);
    expect(screen.getByText("No logs yet")).toBeInTheDocument();
  });
});

describe("ConsolePanel - displays logs", () => {
  it("shows a log message", () => {
    addLog("info", "Request sent");
    render(<ConsolePanel />);
    expect(screen.getByText("Request sent")).toBeInTheDocument();
  });

  it("shows multiple logs", () => {
    addLog("info", "First log");
    addLog("error", "Something failed");
    render(<ConsolePanel />);
    expect(screen.getByText("First log")).toBeInTheDocument();
    expect(screen.getByText("Something failed")).toBeInTheDocument();
  });

  it("shows log level badges", () => {
    addLog("warn", "Watch out");
    render(<ConsolePanel />);
    expect(screen.getByText("warn")).toBeInTheDocument();
  });
});

describe("ConsolePanel - filter buttons", () => {
  it("renders all filter buttons", () => {
    render(<ConsolePanel />);
    expect(screen.getByText("All")).toBeInTheDocument();
    expect(screen.getByText("Info")).toBeInTheDocument();
    expect(screen.getByText("Warning")).toBeInTheDocument();
    expect(screen.getByText("Error")).toBeInTheDocument();
  });

  it("shows count badge on All when there are logs", () => {
    addLog("info", "test");
    addLog("error", "oops");
    render(<ConsolePanel />);
    // The All filter button should show count "2"
    const allButton = screen.getByText("All").closest("button")!;
    expect(allButton.textContent).toContain("2");
  });

  it("filters to show only error logs when Error filter is clicked", () => {
    addLog("info", "Info message");
    addLog("error", "Error message");
    render(<ConsolePanel />);

    fireEvent.click(screen.getByText("Error"));

    expect(screen.getByText("Error message")).toBeInTheDocument();
    expect(screen.queryByText("Info message")).not.toBeInTheDocument();
  });

  it("filters to show only warning logs when Warning filter is clicked", () => {
    addLog("info", "Info message");
    addLog("warn", "Warning message");
    addLog("error", "Error message");
    render(<ConsolePanel />);

    fireEvent.click(screen.getByText("Warning"));

    expect(screen.getByText("Warning message")).toBeInTheDocument();
    expect(screen.queryByText("Info message")).not.toBeInTheDocument();
    expect(screen.queryByText("Error message")).not.toBeInTheDocument();
  });

  it("Info filter shows info, success, debug, trace logs", () => {
    addLog("info", "Info msg");
    addLog("success", "Success msg");
    addLog("error", "Error msg");
    render(<ConsolePanel />);

    fireEvent.click(screen.getByText("Info"));

    expect(screen.getByText("Info msg")).toBeInTheDocument();
    expect(screen.getByText("Success msg")).toBeInTheDocument();
    expect(screen.queryByText("Error msg")).not.toBeInTheDocument();
  });

  it("shows 'No error logs' message when filter has no matching logs", () => {
    addLog("info", "Just info");
    render(<ConsolePanel />);

    fireEvent.click(screen.getByText("Error"));

    expect(screen.getByText("No error logs")).toBeInTheDocument();
  });

  it("All filter shows all logs", () => {
    addLog("info", "Info msg");
    addLog("warn", "Warn msg");
    addLog("error", "Error msg");
    render(<ConsolePanel />);

    // Switch to error filter first
    fireEvent.click(screen.getByText("Error"));
    expect(screen.queryByText("Info msg")).not.toBeInTheDocument();

    // Switch back to All
    fireEvent.click(screen.getByText("All"));
    expect(screen.getByText("Info msg")).toBeInTheDocument();
    expect(screen.getByText("Warn msg")).toBeInTheDocument();
    expect(screen.getByText("Error msg")).toBeInTheDocument();
  });
});

describe("ConsolePanel - clear button", () => {
  it("clears all logs when clear button is clicked", () => {
    addLog("info", "Test log");
    render(<ConsolePanel />);
    expect(screen.getByText("Test log")).toBeInTheDocument();

    // Click trash icon button
    const clearBtn = document.querySelector('[title="Clear"]') as HTMLElement;
    fireEvent.click(clearBtn);

    expect(useConsoleStore.getState().logs).toHaveLength(0);
    expect(screen.getByText("No logs yet")).toBeInTheDocument();
  });
});

describe("ConsolePanel - close button", () => {
  it("calls setOpen(false) when X is clicked", () => {
    render(<ConsolePanel />);
    const buttons = document.querySelectorAll("button");
    // Last button is the X close button
    const closeBtn = buttons[buttons.length - 1];
    fireEvent.click(closeBtn);
    expect(useConsoleStore.getState().open).toBe(false);
  });
});
