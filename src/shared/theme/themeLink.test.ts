import { describe, expect, it } from "vitest";
import {
  buildThemeLink,
  readThemeLinkParam,
  urlWithoutThemeParam,
} from "./themeLink";

describe("reading a theme link", () => {
  it("reads a known theme id, with or without the leading question mark", () => {
    expect(readThemeLinkParam("?theme=starship")).toEqual({
      hasThemeParam: true,
      themeId: "starship",
    });
    expect(readThemeLinkParam("theme=paper").themeId).toBe("paper");
  });

  it("reads the Arcade theme id", () => {
    expect(readThemeLinkParam("?theme=arcade").themeId).toBe("arcade");
  });

  it("reads the Swiss theme ids", () => {
    expect(readThemeLinkParam("?theme=swiss-light").themeId).toBe("swiss-light");
    expect(readThemeLinkParam("?theme=swiss-dark").themeId).toBe("swiss-dark");
  });

  it("accepts legacy theme spellings like saved themes do", () => {
    expect(readThemeLinkParam("?theme=tavern").themeId).toBe("cozy-wood");
    expect(readThemeLinkParam("?theme=cozywood").themeId).toBe("cozy-wood");
  });

  it("reports an unknown theme as present but invalid", () => {
    expect(readThemeLinkParam("?theme=kaamos")).toEqual({
      hasThemeParam: true,
      themeId: null,
    });
    expect(readThemeLinkParam("?theme=")).toEqual({
      hasThemeParam: true,
      themeId: null,
    });
  });

  it("reports no parameter when there is none", () => {
    expect(readThemeLinkParam("")).toEqual({ hasThemeParam: false, themeId: null });
    expect(readThemeLinkParam("?other=1")).toEqual({
      hasThemeParam: false,
      themeId: null,
    });
  });
});

describe("building and stripping a theme link", () => {
  it("sets the theme parameter, keeping path, other parameters and hash", () => {
    expect(buildThemeLink("https://example.test/apps/grocer/?x=1#top", "starship")).toBe(
      "https://example.test/apps/grocer/?x=1&theme=starship#top",
    );
  });

  it("replaces an existing theme parameter instead of duplicating it", () => {
    expect(buildThemeLink("https://example.test/?theme=paper", "starship")).toBe(
      "https://example.test/?theme=starship",
    );
  });

  it("strips only the theme parameter, keeping everything else", () => {
    expect(
      urlWithoutThemeParam("https://example.test/apps/divvy/?theme=paper&x=1#top"),
    ).toBe("https://example.test/apps/divvy/?x=1#top");
    expect(urlWithoutThemeParam("https://example.test/?theme=paper")).toBe(
      "https://example.test/",
    );
  });

  it("leaves a URL without a theme parameter unchanged", () => {
    expect(urlWithoutThemeParam("https://example.test/?x=1")).toBe(
      "https://example.test/?x=1",
    );
  });
});
