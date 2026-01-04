import * as React from "react";

interface Variable {
  id: string;
  name: string;
  description: string;
  key: string;
  resolvedType: string;
  type: string;
  collectionId: string;
  collectionName: string;
  value: any;
  valuesByMode: any;
}

interface VariableCollection {
  name: string;
  variables: Variable[];
}

interface VariablePickerProps {
  onClose?: () => void;
}

const VariablePicker: React.FC<VariablePickerProps> = ({ onClose }) => {
  const [variables, setVariables] = React.useState<Variable[]>([]);
  const [collections, setCollections] = React.useState<VariableCollection[]>(
    []
  );
  const [searchTerm, setSearchTerm] = React.useState("");
  const [expandedCollections, setExpandedCollections] = React.useState<
    Set<string>
  >(new Set());
  const [expandedCategories, setExpandedCategories] = React.useState<
    Set<string>
  >(new Set());
  const [isLoading, setIsLoading] = React.useState(true);
  const [currentElementInfo, setCurrentElementInfo] = React.useState<any>(null);
  const [recommendedVariables, setRecommendedVariables] = React.useState<
    Variable[]
  >([]);
  const [designSystemViolations, setDesignSystemViolations] = React.useState<
    any[]
  >([]);
  const [isScanning, setIsScanning] = React.useState(false);
  const [frameAnalysisResults, setFrameAnalysisResults] = React.useState<any>(
    null
  );
  const [isAnalyzing, setIsAnalyzing] = React.useState(false);
  const [liveVariablesLoaded, setLiveVariablesLoaded] = React.useState(false);
  const [libraryStatus, setLibraryStatus] = React.useState<any>(null);
  const [showLibraryGuidance, setShowLibraryGuidance] = React.useState(false);

  React.useEffect(() => {
    loadVariables();

    // Listen for trigger scan event from analysis page
    const handleTriggerScan = () => {
      scanForViolations();
    };

    window.addEventListener("triggerVariableScan", handleTriggerScan);
    return () =>
      window.removeEventListener("triggerVariableScan", handleTriggerScan);
  }, []);

  // Trigger analysis when variables are loaded
  React.useEffect(() => {
    if (variables.length > 0) {
      // Auto-analyze frame selection when variables are ready
      setTimeout(() => {
        analyzeFrameSelection();
      }, 1000);
    }
  }, [variables]);

  const loadVariables = async () => {
    setIsLoading(true);

    // Get available libraries
    parent.postMessage(
      {
        pluginMessage: {
          type: "get-available-libraries"
        }
      },
      "*"
    );

    // Get current live variables from Figma
    parent.postMessage(
      {
        pluginMessage: {
          type: "get-current-variables"
        }
      },
      "*"
    );

    // Check library status to provide guidance if needed
    parent.postMessage(
      {
        pluginMessage: {
          type: "check-library-status"
        }
      },
      "*"
    );

    // Get current element information
    parent.postMessage(
      {
        pluginMessage: {
          type: "get-current-element-info"
        }
      },
      "*"
    );

    // Auto-analyze frame selection if available
    setTimeout(() => {
      analyzeFrameSelection();
    }, 500);
  };

  const scanForViolations = () => {
    setIsScanning(true);
    parent.postMessage(
      {
        pluginMessage: {
          type: "scan-design-system-violations"
        }
      },
      "*"
    );
  };

  const analyzeFrameSelection = () => {
    setIsAnalyzing(true);
    parent.postMessage(
      {
        pluginMessage: {
          type: "analyze-design-system-usage",
          libraryIndex: 0 // Use first library (Elara)
        }
      },
      "*"
    );
  };

  React.useEffect(() => {
    const handleMessage = (event: MessageEvent) => {
      const { type, availableLibraries, elementInfo, violations, result } =
        event.data.pluginMessage || {};

      if (
        type === "libraries-loaded" &&
        availableLibraries.length > 0 &&
        !liveVariablesLoaded
      ) {
        // Only use saved library data if live variables haven't been loaded yet
        const library = availableLibraries[0];
        if (library.variables) {
          console.log(
            `Loading ${library.variables.length} variables from saved library (fallback)`
          );
          setVariables(library.variables);
          organizeVariables(library.variables);
        }
        setIsLoading(false);
      }

      if (type === "current-variables-loaded") {
        // Use current live variables from Figma - these are guaranteed to be assignable
        const { variables: liveVariables } = event.data.pluginMessage;
        if (liveVariables && liveVariables.length > 0) {
          console.log(
            `Loaded ${liveVariables.length} live variables from Figma - these will be used for assignment`
          );
          setVariables(liveVariables);
          organizeVariables(liveVariables);
          setLiveVariablesLoaded(true);
          setIsLoading(false);
        } else {
          console.log("No live variables found in current file");
          setLiveVariablesLoaded(true);
          setIsLoading(false);
        }
      }

      if (type === "current-element-info") {
        setCurrentElementInfo(elementInfo);
        // If we have variables, find recommendations
        if (variables.length > 0) {
          findRecommendations(elementInfo, variables);
        }
      }

      if (type === "design-system-violations") {
        setDesignSystemViolations(violations || []);
        setIsScanning(false);
      }

      if (type === "analysis-complete") {
        setFrameAnalysisResults(result);
        setIsAnalyzing(false);
        // Also trigger violation scan to show elements needing variable assignment
        setTimeout(() => scanForViolations(), 100);
      }

      if (type === "library-status-checked") {
        const { status } = event.data.pluginMessage;
        setLibraryStatus(status);
        if (status.needsLibraryEnable) {
          setShowLibraryGuidance(true);
        }
      }

      if (type === "trigger-library-check") {
        // Re-check library status and show guidance
        setShowLibraryGuidance(true);
        parent.postMessage(
          {
            pluginMessage: {
              type: "check-library-status"
            }
          },
          "*"
        );
      }

      if (type === "analysis-error") {
        setIsAnalyzing(false);
        setFrameAnalysisResults(null);
      }
    };

    window.addEventListener("message", handleMessage);
    return () => window.removeEventListener("message", handleMessage);
  }, []);

  const organizeVariables = (vars: Variable[]) => {
    // Group by collection first, then organize by type/theme within each collection
    const collections: { [key: string]: Variable[] } = {};

    vars.forEach(variable => {
      if (!collections[variable.collectionName]) {
        collections[variable.collectionName] = [];
      }
      collections[variable.collectionName].push(variable);
    });

    const organized = Object.entries(collections).map(([name, variables]) => ({
      name,
      variables: variables.sort((a, b) => {
        // Sort by variable type first, then by name
        const typeA = a.resolvedType || "";
        const typeB = b.resolvedType || "";
        if (typeA !== typeB) {
          // Put colors first, then numbers, then strings
          const typeOrder = { COLOR: 0, FLOAT: 1, STRING: 2, BOOLEAN: 3 };
          return (typeOrder[typeA] || 4) - (typeOrder[typeB] || 4);
        }
        return a.name.localeCompare(b.name);
      })
    }));

    setCollections(organized);

    // Auto-expand the Theme collection if it exists
    const themeCollection = organized.find(col =>
      col.name.toLowerCase().includes("theme")
    );
    if (themeCollection) {
      setExpandedCollections(new Set([themeCollection.name]));
    } else if (organized.length > 0) {
      setExpandedCollections(new Set([organized[0].name]));
    }

    // If we have current element info, find recommendations
    if (currentElementInfo) {
      findRecommendations(currentElementInfo, vars);
    }
  };

  const findRecommendations = (elementInfo: any, vars: Variable[]) => {
    if (!elementInfo) return;

    const recommendations: Variable[] = [];

    // If element has a color that's not using variables, recommend color variables
    if (elementInfo.fillColor && !elementInfo.hasDesignSystemFill) {
      const colorVars = vars.filter(v => v.resolvedType === "COLOR");
      // Find closest color match (simplified - in real implementation you'd use color distance)
      const closestColorVar = colorVars.find(
        v =>
          v.name.toLowerCase().includes("primary") ||
          v.name.toLowerCase().includes("main")
      );
      if (closestColorVar) recommendations.push(closestColorVar);
    }

    // If element has border radius not using variables, recommend number variables
    if (elementInfo.cornerRadius && !elementInfo.hasDesignSystemRadius) {
      const numberVars = vars.filter(
        v =>
          v.resolvedType === "FLOAT" && v.name.toLowerCase().includes("radius")
      );
      const closestRadiusVar = numberVars.find(
        v => Math.abs(parseFloat(v.value) - elementInfo.cornerRadius) <= 4
      );
      if (closestRadiusVar) recommendations.push(closestRadiusVar);
    }

    setRecommendedVariables(recommendations);
  };

  const getVariablesByCategory = (collectionVars: Variable[]) => {
    const categories: { [key: string]: Variable[] } = {};

    collectionVars.forEach(variable => {
      let category = "";

      // Organize by usage type (Fill, Stroke, Effects) instead of semantic meaning
      if (variable.resolvedType === "COLOR") {
        // Categorize color variables by their intended usage
        if (
          variable.name.includes("Stroke") ||
          variable.name.includes("stroke") ||
          variable.name.includes("Border") ||
          variable.name.includes("border") ||
          variable.name.includes("Outline") ||
          variable.name.includes("outline")
        ) {
          category = "🔲 Stroke";
        } else if (
          variable.name.includes("Shadow") ||
          variable.name.includes("shadow") ||
          variable.name.includes("Effect") ||
          variable.name.includes("effect") ||
          variable.name.includes("Drop") ||
          variable.name.includes("Blur") ||
          variable.name.includes("Glow")
        ) {
          category = "✨ Effects";
        } else {
          // Default color variables are for Fill usage (backgrounds, text, etc.)
          category = "🎨 Fill";
        }
      } else if (variable.resolvedType === "FLOAT") {
        // Numeric variables - could be spacing, radius, opacity, etc.
        if (
          variable.name.includes("radius") ||
          variable.name.includes("Radius") ||
          variable.name.includes("corner") ||
          variable.name.includes("Corner")
        ) {
          category = "📐 Border Radius";
        } else if (
          variable.name.includes("shadow") ||
          variable.name.includes("Shadow") ||
          variable.name.includes("blur") ||
          variable.name.includes("Blur") ||
          variable.name.includes("offset")
        ) {
          category = "✨ Effects";
        } else if (
          variable.name.includes("opacity") ||
          variable.name.includes("Opacity") ||
          variable.name.includes("alpha") ||
          variable.name.includes("Alpha")
        ) {
          category = "🔍 Opacity";
        } else if (
          variable.name.includes("spacing") ||
          variable.name.includes("Spacing") ||
          variable.name.includes("padding") ||
          variable.name.includes("Padding") ||
          variable.name.includes("margin") ||
          variable.name.includes("Margin") ||
          variable.name.includes("gap") ||
          variable.name.includes("Gap")
        ) {
          category = "📏 Spacing";
        } else {
          category = "🔢 Numbers";
        }
      } else if (variable.resolvedType === "STRING") {
        // Text/string variables
        if (
          variable.name.includes("font") ||
          variable.name.includes("Font") ||
          variable.name.includes("typography") ||
          variable.name.includes("Typography") ||
          variable.name.includes("text") ||
          variable.name.includes("Text")
        ) {
          category = "📚 Typography";
        } else {
          category = "📝 Text";
        }
      } else if (variable.resolvedType === "BOOLEAN") {
        category = "🔘 Boolean";
      } else {
        // Fallback for unknown types
        category = "📂 Other";
      }

      if (!categories[category]) {
        categories[category] = [];
      }
      categories[category].push(variable);
    });

    // Sort categories by usage type importance for design work
    const categoryOrder = {
      "🎨 Fill": 0, // Most common - backgrounds, text colors
      "🔲 Stroke": 1, // Border colors
      "✨ Effects": 2, // Shadows, glows, effects
      "📐 Border Radius": 3, // Corner radius values
      "🔍 Opacity": 4, // Transparency values
      "📏 Spacing": 5, // Padding, margins, gaps
      "📚 Typography": 6, // Font-related
      "🔢 Numbers": 7, // Other numeric values
      "📝 Text": 8, // String values
      "🔘 Boolean": 9, // Boolean flags
      "📂 Other": 10 // Everything else
    };

    return Object.entries(categories).sort(([a], [b]) => {
      const orderA = categoryOrder[a] ?? 999;
      const orderB = categoryOrder[b] ?? 999;
      if (orderA !== orderB) return orderA - orderB;
      return a.localeCompare(b);
    });
  };

  const filteredCollections = collections
    .map(collection => ({
      ...collection,
      variables: collection.variables.filter(
        variable =>
          variable.name.toLowerCase().includes(searchTerm.toLowerCase()) ||
          variable.description?.toLowerCase().includes(searchTerm.toLowerCase())
      )
    }))
    .filter(collection => collection.variables.length > 0);

  const toggleCollection = (collectionName: string) => {
    const newExpanded = new Set(expandedCollections);
    if (newExpanded.has(collectionName)) {
      newExpanded.delete(collectionName);
    } else {
      newExpanded.add(collectionName);
    }
    setExpandedCollections(newExpanded);
  };

  const toggleCategory = (categoryKey: string) => {
    const newExpanded = new Set(expandedCategories);
    if (newExpanded.has(categoryKey)) {
      newExpanded.delete(categoryKey);
    } else {
      newExpanded.add(categoryKey);
    }
    setExpandedCategories(newExpanded);
  };

  const getVariableValueDisplay = (variable: Variable) => {
    if (variable.resolvedType === "COLOR") {
      // For color variables, try to show a color swatch
      const colorValue = variable.value;
      if (typeof colorValue === "object" && colorValue.r !== undefined) {
        const { r, g, b, a = 1 } = colorValue;
        const rgb = `rgba(${Math.round(r * 255)}, ${Math.round(
          g * 255
        )}, ${Math.round(b * 255)}, ${a})`;
        return (
          <div
            className="variable-color-swatch"
            style={{ backgroundColor: rgb }}
            title={rgb}
          />
        );
      }
    }

    return <span className="variable-value">{String(variable.value)}</span>;
  };

  const getVariableTypeIcon = (type: string) => {
    switch (type) {
      case "COLOR":
        return "🎨";
      case "FLOAT":
        return "#";
      case "STRING":
        return "T";
      case "BOOLEAN":
        return "✓";
      default:
        return "•";
    }
  };

  if (isLoading) {
    return (
      <div className="variable-picker">
        <div className="variable-picker-header">
          <h2>Design System Variables</h2>
          {onClose && (
            <button className="close-button" onClick={onClose}>
              ×
            </button>
          )}
        </div>
        <div className="loading-state">
          <div className="spinner"></div>
          <p>Loading Elara Design System variables...</p>
        </div>
      </div>
    );
  }

  return (
    <div className="variable-picker">
      <div className="variable-picker-header">
        <h2>Design System Variables</h2>
        {onClose && (
          <button className="close-button" onClick={onClose}>
            ×
          </button>
        )}
      </div>

      {/* Library Status and Guidance */}
      {showLibraryGuidance && libraryStatus && (
        <div
          className="library-guidance-banner"
          style={{
            background: "#fff3cd",
            border: "1px solid #ffeaa7",
            borderRadius: "4px",
            padding: "12px",
            margin: "8px 16px",
            fontSize: "13px"
          }}
        >
          <div
            style={{
              display: "flex",
              alignItems: "center",
              marginBottom: "8px"
            }}
          >
            <span style={{ fontSize: "16px", marginRight: "6px" }}>⚠️</span>
            <strong>Design System Library Not Enabled</strong>
            <button
              onClick={() => setShowLibraryGuidance(false)}
              style={{
                marginLeft: "auto",
                background: "none",
                border: "none",
                fontSize: "16px",
                cursor: "pointer",
                color: "#666"
              }}
            >
              ×
            </button>
          </div>
          <p style={{ margin: "0 0 8px 0", color: "#856404" }}>
            {libraryStatus.missingVariables?.length > 0
              ? `${libraryStatus.missingVariables.length} design system variables are missing. `
              : "Your design system library needs to be enabled to use these variables."}
          </p>
          <div style={{ fontSize: "12px", color: "#856404" }}>
            <strong>How to fix this:</strong>
            <ol style={{ margin: "4px 0 0 16px", paddingLeft: "0" }}>
              {libraryStatus.instructions?.map(
                (instruction: string, index: number) => (
                  <li key={index} style={{ margin: "2px 0" }}>
                    {instruction}
                  </li>
                )
              )}
            </ol>
          </div>
          <button
            onClick={loadVariables}
            style={{
              marginTop: "8px",
              background: "#007aff",
              color: "white",
              border: "none",
              borderRadius: "4px",
              padding: "6px 12px",
              fontSize: "12px",
              cursor: "pointer"
            }}
          >
            Refresh Variables
          </button>
        </div>
      )}

      <div className="variable-picker-content">
        <div className="search-section">
          <input
            type="text"
            placeholder="Search variables by usage type (e.g. 'Fill', 'Stroke', 'Effects', 'Spacing')..."
            value={searchTerm}
            onChange={e => setSearchTerm(e.target.value)}
            className="search-input"
          />
          <div className="quick-filters">
            <button
              className="filter-btn"
              onClick={() => setSearchTerm("Fill")}
            >
              🎨 Fill Colors
            </button>
            <button
              className="filter-btn"
              onClick={() => setSearchTerm("Stroke")}
            >
              🔲 Stroke Colors
            </button>
            <button
              className="filter-btn"
              onClick={() => setSearchTerm("Effects")}
            >
              ✨ Effects
            </button>
            <button
              className="filter-btn"
              onClick={() => setSearchTerm("Spacing")}
            >
              📏 Spacing
            </button>
            <button
              className="filter-btn"
              style={{ background: "#e8f5e8", borderColor: "#28a745" }}
              onClick={() => {
                analyzeFrameSelection();
              }}
            >
              🔍 Show Analysis
            </button>
            <button
              className="filter-btn"
              style={{ background: "#fff3cd", borderColor: "#ffc107" }}
              onClick={() => {
                // Scroll to problem areas
                const problemSection = document.querySelector(
                  ".outside-elements-section"
                );
                if (problemSection) {
                  problemSection.scrollIntoView({
                    behavior: "smooth",
                    block: "start"
                  });
                }
              }}
            >
              ⚠️ Problem Areas
            </button>
            <button className="filter-btn" onClick={() => setSearchTerm("")}>
              🔄 All
            </button>
          </div>
        </div>

        {/* Frame Analysis Section */}
        <div className="frame-analysis-section">
          <div className="frame-analysis-header">
            <h3>📊 Frame Analysis</h3>
            <button
              className="analyze-button"
              onClick={analyzeFrameSelection}
              disabled={isAnalyzing}
            >
              {isAnalyzing ? "Analyzing..." : "Analyze Selection"}
            </button>
          </div>

          {!frameAnalysisResults && !isAnalyzing && (
            <div
              style={{
                padding: "12px",
                background: "#f8f9fa",
                borderRadius: "6px",
                fontSize: "12px",
                color: "#666",
                textAlign: "center"
              }}
            >
              Select a frame or elements in Figma, then click "Analyze
              Selection" to see design system usage
            </div>
          )}

          {frameAnalysisResults && (
            <div className="violations-summary">
              <span className="violations-count">
                {Math.round(frameAnalysisResults.overallUsage)}% Design System
                Usage
              </span>
              <div
                style={{ fontSize: "12px", color: "#666", marginTop: "4px" }}
              >
                Components:{" "}
                {frameAnalysisResults.categories?.components?.used || 0}/
                {frameAnalysisResults.categories?.components?.total || 0} •
                Variables:{" "}
                {frameAnalysisResults.categories?.variables?.used || 0}/
                {frameAnalysisResults.categories?.variables?.total || 0} •
                Styles: {frameAnalysisResults.categories?.styles?.used || 0}/
                {frameAnalysisResults.categories?.styles?.total || 0}
              </div>
            </div>
          )}

          {frameAnalysisResults && frameAnalysisResults.outsideDesignSystem && (
            <div
              style={{
                marginTop: "12px",
                padding: "8px 12px",
                background: "#fff3cd",
                borderRadius: "4px",
                fontSize: "12px"
              }}
            >
              <strong>Elements outside design system:</strong>
              <br />
              {frameAnalysisResults.outsideDesignSystem.components > 0 &&
                `${frameAnalysisResults.outsideDesignSystem.components} Components • `}
              {frameAnalysisResults.outsideDesignSystem.variables > 0 &&
                `${frameAnalysisResults.outsideDesignSystem.variables} Variables • `}
              {frameAnalysisResults.outsideDesignSystem.styles > 0 &&
                `${frameAnalysisResults.outsideDesignSystem.styles} Styles`}
            </div>
          )}

          {frameAnalysisResults && frameAnalysisResults.outsideElements && (
            <div
              className="outside-elements-section"
              style={{ marginTop: "12px" }}
            >
              <div
                style={{
                  display: "flex",
                  flexDirection: "column",
                  marginBottom: "8px"
                }}
              >
                <div
                  style={{
                    display: "flex",
                    justifyContent: "space-between",
                    alignItems: "center"
                  }}
                >
                  <h4 style={{ margin: "0", fontSize: "13px", color: "#333" }}>
                    📊 Elements Using Custom Values
                  </h4>
                </div>
                <div
                  style={{
                    fontSize: "10px",
                    color: "#666",
                    margin: "4px 0",
                    padding: "4px 8px",
                    background: "#f0f8ff",
                    borderRadius: "4px",
                    border: "1px solid #e0e8f0"
                  }}
                >
                  💡 Click on any element below to navigate to it in Figma, then
                  assign variables using Figma's native tools
                </div>
              </div>

              {/* Outside Components */}
              {frameAnalysisResults.outsideElements.components.length > 0 && (
                <div className="outside-group" style={{ marginBottom: "12px" }}>
                  <h5
                    style={{
                      fontSize: "12px",
                      color: "#666",
                      margin: "0 0 6px 0"
                    }}
                  >
                    📦 Components (
                    {frameAnalysisResults.outsideElements.components.length})
                  </h5>
                  <div
                    className="outside-items"
                    style={{
                      display: "flex",
                      flexDirection: "column",
                      gap: "4px"
                    }}
                  >
                    {frameAnalysisResults.outsideElements.components
                      .slice(0, 8)
                      .map((comp, index) => (
                        <div
                          key={index}
                          style={{
                            display: "flex",
                            justifyContent: "space-between",
                            alignItems: "center",
                            padding: "6px 8px",
                            background: "#f8f8f8",
                            borderRadius: "4px",
                            fontSize: "11px",
                            border: "1px solid #e0e0e0",
                            cursor: "pointer",
                            transition: "all 0.2s ease"
                          }}
                          onClick={() => {
                            // Select this component in Figma
                            if (comp.nodeId) {
                              parent.postMessage(
                                {
                                  pluginMessage: {
                                    type: "select-multiple-layers",
                                    nodeArray: [comp.nodeId]
                                  }
                                },
                                "*"
                              );
                            }
                          }}
                          onMouseOver={e => {
                            e.currentTarget.style.background = "#e3f2fd";
                            e.currentTarget.style.transform =
                              "translateY(-1px)";
                          }}
                          onMouseOut={e => {
                            e.currentTarget.style.background = "#f8f8f8";
                            e.currentTarget.style.transform = "translateY(0)";
                          }}
                        >
                          <div
                            style={{
                              display: "flex",
                              flexDirection: "column",
                              flex: 1
                            }}
                          >
                            <span style={{ fontWeight: "500", color: "#333" }}>
                              {comp.name}
                            </span>
                            <span
                              style={{
                                color: "#666",
                                fontSize: "9px",
                                opacity: 0.8
                              }}
                            >
                              {comp.type === "INSTANCE" &&
                              comp.mainComponentName
                                ? `Instance of ${comp.mainComponentName}`
                                : comp.type}
                            </span>
                          </div>
                          <div
                            style={{
                              background: "#ff6b6b",
                              color: "white",
                              padding: "2px 6px",
                              borderRadius: "3px",
                              fontSize: "9px",
                              fontWeight: "500"
                            }}
                          >
                            OUTSIDE
                          </div>
                        </div>
                      ))}
                    {frameAnalysisResults.outsideElements.components.length >
                      8 && (
                      <div
                        style={{
                          fontSize: "10px",
                          color: "#666",
                          fontStyle: "italic",
                          textAlign: "center",
                          padding: "4px",
                          background: "#f0f0f0",
                          borderRadius: "3px"
                        }}
                      >
                        +
                        {frameAnalysisResults.outsideElements.components
                          .length - 8}{" "}
                        more components not from design system
                      </div>
                    )}
                  </div>
                  <div
                    style={{
                      marginTop: "8px",
                      padding: "6px 8px",
                      background: "#e8f4fd",
                      borderRadius: "4px",
                      fontSize: "10px",
                      color: "#1976d2"
                    }}
                  >
                    💡 These components should be replaced with Elara Design
                    System components for consistency
                  </div>
                </div>
              )}

              {/* Outside Variables/Hardcoded Values */}
              {frameAnalysisResults.outsideElements.variables.length > 0 && (
                <div className="outside-group" style={{ marginBottom: "12px" }}>
                  <h5
                    style={{
                      fontSize: "12px",
                      color: "#666",
                      margin: "0 0 6px 0"
                    }}
                  >
                    🎯 Values Needing Variables (
                    {frameAnalysisResults.outsideElements.variables.length})
                  </h5>
                  <div
                    className="outside-items"
                    style={{
                      display: "flex",
                      flexDirection: "column",
                      gap: "4px"
                    }}
                  >
                    {frameAnalysisResults.outsideElements.variables
                      .slice(0, 8)
                      .map((variable, index) => (
                        <div
                          key={index}
                          style={{
                            display: "flex",
                            justifyContent: "space-between",
                            alignItems: "center",
                            padding: "8px 10px",
                            background: "#fff8e1",
                            borderRadius: "6px",
                            fontSize: "11px",
                            border: "1px solid #ffcc02",
                            cursor: "pointer",
                            transition: "all 0.2s ease"
                          }}
                          onClick={() => {
                            // Select this element in Figma (like Errors List tab)
                            if (variable.nodeId) {
                              parent.postMessage(
                                {
                                  pluginMessage: {
                                    type: "select-multiple-layers",
                                    nodeArray: [variable.nodeId]
                                  }
                                },
                                "*"
                              );
                            }
                          }}
                          onMouseOver={e => {
                            e.currentTarget.style.background = "#ffeb3b";
                            e.currentTarget.style.transform =
                              "translateY(-1px)";
                          }}
                          onMouseOut={e => {
                            e.currentTarget.style.background = "#fff8e1";
                            e.currentTarget.style.transform = "translateY(0)";
                          }}
                        >
                          <div
                            style={{
                              display: "flex",
                              flexDirection: "column",
                              flex: 1
                            }}
                          >
                            <span style={{ fontWeight: "500", color: "#333" }}>
                              {variable.name}
                            </span>
                            <span
                              style={{
                                color: "#666",
                                fontSize: "9px",
                                opacity: 0.8
                              }}
                            >
                              Hardcoded value - needs design system variable
                            </span>
                          </div>
                          <button
                            style={{
                              background: "#007aff",
                              color: "white",
                              border: "none",
                              padding: "4px 8px",
                              borderRadius: "4px",
                              fontSize: "10px",
                              cursor: "pointer",
                              fontWeight: "500",
                              transition: "all 0.2s"
                            }}
                            onMouseOver={e =>
                              (e.target.style.background = "#0056b3")
                            }
                            onMouseOut={e =>
                              (e.target.style.background = "#007aff")
                            }
                            onClick={() => {
                              // Select the element in Figma
                              if (variable.nodeId) {
                                // Navigate to the specific element first
                                parent.postMessage(
                                  {
                                    pluginMessage: {
                                      type: "navigate-to-element",
                                      nodeId: variable.nodeId,
                                      elementName: variable.name
                                    }
                                  },
                                  "*"
                                );
                              }

                              // Then expand variables collection for assignment
                              setTimeout(() => {
                                if (collections.length > 0) {
                                  setExpandedCollections(
                                    new Set([collections[0].name])
                                  );
                                }
                                // Scroll to variables section
                                const variablesSection = document.querySelector(
                                  ".collections-list"
                                );
                                if (variablesSection) {
                                  variablesSection.scrollIntoView({
                                    behavior: "smooth",
                                    block: "start"
                                  });
                                }
                              }, 300);
                            }}
                          >
                            Go to Element
                          </button>
                        </div>
                      ))}
                    {frameAnalysisResults.outsideElements.variables.length >
                      8 && (
                      <div
                        style={{
                          fontSize: "10px",
                          color: "#666",
                          fontStyle: "italic",
                          textAlign: "center",
                          padding: "6px",
                          background: "#fff8e1",
                          borderRadius: "4px",
                          border: "1px solid #ffcc02"
                        }}
                      >
                        +
                        {frameAnalysisResults.outsideElements.variables.length -
                          8}{" "}
                        more values need design system variables
                      </div>
                    )}
                  </div>
                  <div
                    style={{
                      marginTop: "8px",
                      padding: "8px 10px",
                      background: "#e8f5e8",
                      borderRadius: "4px",
                      fontSize: "10px",
                      color: "#2e7d32"
                    }}
                  >
                    ✨ Click elements above to navigate to them in Figma, then
                    use Figma's native tools to assign variables
                  </div>
                </div>
              )}

              {/* Outside Styles */}
              {frameAnalysisResults.outsideElements.styles.length > 0 && (
                <div className="outside-group">
                  <h5
                    style={{
                      fontSize: "12px",
                      color: "#666",
                      margin: "0 0 6px 0"
                    }}
                  >
                    🎨 Custom Styles (
                    {frameAnalysisResults.outsideElements.styles.length})
                  </h5>
                  <div
                    className="outside-items"
                    style={{
                      display: "flex",
                      flexDirection: "column",
                      gap: "4px"
                    }}
                  >
                    {frameAnalysisResults.outsideElements.styles
                      .slice(0, 5)
                      .map((style, index) => (
                        <div
                          key={index}
                          style={{
                            display: "flex",
                            justifyContent: "space-between",
                            alignItems: "center",
                            padding: "6px 8px",
                            background: "#f8f8f8",
                            borderRadius: "4px",
                            fontSize: "11px",
                            cursor: "pointer",
                            transition: "all 0.2s ease"
                          }}
                          onClick={() => {
                            // Select this styled element in Figma
                            if (style.nodeId) {
                              parent.postMessage(
                                {
                                  pluginMessage: {
                                    type: "select-multiple-layers",
                                    nodeArray: [style.nodeId]
                                  }
                                },
                                "*"
                              );
                            }
                          }}
                          onMouseOver={e => {
                            e.currentTarget.style.background = "#f3e5f5";
                            e.currentTarget.style.transform =
                              "translateY(-1px)";
                          }}
                          onMouseOut={e => {
                            e.currentTarget.style.background = "#f8f8f8";
                            e.currentTarget.style.transform = "translateY(0)";
                          }}
                        >
                          <span>{style.name}</span>
                          <span style={{ color: "#666", fontSize: "10px" }}>
                            {style.type}
                          </span>
                        </div>
                      ))}
                    {frameAnalysisResults.outsideElements.styles.length > 5 && (
                      <div
                        style={{
                          fontSize: "10px",
                          color: "#666",
                          fontStyle: "italic"
                        }}
                      >
                        +
                        {frameAnalysisResults.outsideElements.styles.length - 5}{" "}
                        more styles
                      </div>
                    )}
                  </div>
                </div>
              )}
            </div>
          )}
        </div>

        {/* Design System Violations Detector */}
        <div className="violations-section">
          <div className="violations-header">
            <h3>🔍 Hardcoded Values Detector</h3>
            <button
              className="violations-scan-button"
              onClick={scanForViolations}
              disabled={isScanning}
            >
              {isScanning ? "Scanning..." : "Scan for Hardcoded Values"}
            </button>
          </div>

          {designSystemViolations.length > 0 && (
            <div className="violations-summary">
              <span className="violations-count">
                Found {designSystemViolations.length} elements with hardcoded
                values
              </span>
            </div>
          )}

          {designSystemViolations.length > 0 && (
            <div className="violations-list">
              {designSystemViolations.map(violation => (
                <div key={violation.id} className="violation-item">
                  <div className="violation-info">
                    <div className="violation-header">
                      <span className="violation-type">{violation.type}</span>
                      <span className="violation-element">
                        {violation.elementName}
                      </span>
                    </div>

                    <div className="violation-details">
                      <span className="current-value">
                        Current:
                        {violation.type === "fill" && (
                          <>
                            <div
                              className="violation-color-swatch"
                              style={{
                                backgroundColor: violation.currentValue
                              }}
                            ></div>
                            {violation.currentValue}
                          </>
                        )}
                        {violation.type === "stroke" && (
                          <>
                            <div
                              className="violation-color-swatch"
                              style={{
                                backgroundColor: violation.currentValue
                              }}
                            ></div>
                            {violation.currentValue}
                          </>
                        )}
                        {violation.type === "radius" &&
                          `${violation.currentValue}px`}
                        {violation.type === "width" &&
                          `${violation.currentValue}px`}
                        {violation.type === "height" &&
                          `${violation.currentValue}px`}
                        {violation.type === "padding" &&
                          `${violation.currentValue}px`}
                        {violation.type === "spacing" &&
                          `${violation.currentValue}px`}
                        {violation.type === "text-style" &&
                          violation.currentValue}
                      </span>
                    </div>

                    {violation.recommendedVariable && (
                      <div className="violation-recommendation">
                        <span className="recommended-label">Recommended:</span>
                        <div className="recommended-variable-inline">
                          <span className="variable-type-icon">
                            {getVariableTypeIcon(
                              violation.recommendedVariable.resolvedType
                            )}
                          </span>
                          <span className="variable-name">
                            {violation.recommendedVariable.name
                              .split("/")
                              .pop()}
                          </span>
                          {getVariableValueDisplay(
                            violation.recommendedVariable
                          )}
                        </div>
                        <button
                          className="navigate-button"
                          onClick={() => {
                            // Navigate to the element in Figma
                            parent.postMessage(
                              {
                                pluginMessage: {
                                  type: "navigate-to-element",
                                  nodeId: violation.nodeId,
                                  elementName: violation.elementName
                                }
                              },
                              "*"
                            );
                          }}
                        >
                          Go to Element
                        </button>
                      </div>
                    )}

                    {!violation.recommendedVariable && (
                      <div className="no-recommendation">
                        <span>⚠️ No matching design system variable found</span>
                        <button
                          className="navigate-button"
                          onClick={() => {
                            // Navigate to the element in Figma
                            parent.postMessage(
                              {
                                pluginMessage: {
                                  type: "navigate-to-element",
                                  nodeId: violation.nodeId,
                                  elementName: violation.elementName
                                }
                              },
                              "*"
                            );
                          }}
                        >
                          Go to Element
                        </button>
                      </div>
                    )}
                  </div>
                </div>
              ))}
            </div>
          )}

          {isScanning && (
            <div className="scanning-state">
              <div className="spinner"></div>
              <p>Scanning for hardcoded values...</p>
            </div>
          )}
        </div>

        {currentElementInfo && (
          <div className="current-element-section">
            <div className="current-element-header">
              <h3>Selected Element</h3>
              <span className="element-name">
                {currentElementInfo.name || "Unnamed Element"}
              </span>
            </div>

            {currentElementInfo.hasNonDesignSystemValues && (
              <div className="non-design-system-warning">
                ⚠️ This element uses values outside the design system
              </div>
            )}

            <div className="current-values">
              {currentElementInfo.fillColor && (
                <div className="current-value">
                  <span className="value-label">Fill Color:</span>
                  <div className="color-info">
                    <div
                      className="color-swatch"
                      style={{ backgroundColor: currentElementInfo.fillColor }}
                    ></div>
                    <span className="color-value">
                      {currentElementInfo.fillColor}
                    </span>
                    {!currentElementInfo.hasDesignSystemFill && (
                      <span className="not-design-system">
                        ❌ Not from design system
                      </span>
                    )}
                  </div>
                </div>
              )}

              {currentElementInfo.cornerRadius !== undefined && (
                <div className="current-value">
                  <span className="value-label">Corner Radius:</span>
                  <span className="radius-value">
                    {currentElementInfo.cornerRadius}px
                  </span>
                  {!currentElementInfo.hasDesignSystemRadius && (
                    <span className="not-design-system">
                      ❌ Not from design system
                    </span>
                  )}
                </div>
              )}
            </div>

            {recommendedVariables.length > 0 && (
              <div className="recommendations-section">
                <h4>💡 Recommended Design System Variables</h4>
                <div className="recommended-variables">
                  {recommendedVariables.map(variable => (
                    <div
                      key={variable.id}
                      className="recommended-variable"
                      onClick={() => {
                        parent.postMessage(
                          {
                            pluginMessage: {
                              type: "navigate-to-variable",
                              variableId: variable.id,
                              variableName: variable.name
                            }
                          },
                          "*"
                        );
                      }}
                    >
                      <span className="variable-type-icon">
                        {getVariableTypeIcon(variable.resolvedType)}
                      </span>
                      <span className="variable-name">
                        {variable.name.split("/").pop()}
                      </span>
                      {getVariableValueDisplay(variable)}
                      <button className="quick-view-btn">View</button>
                    </div>
                  ))}
                </div>
              </div>
            )}
          </div>
        )}

        <div className="collections-list">
          {filteredCollections.length === 0 ? (
            <div className="empty-state">
              <p>No variables found matching "{searchTerm}"</p>
            </div>
          ) : (
            filteredCollections.map(collection => {
              const isCollectionExpanded = expandedCollections.has(
                collection.name
              );
              const categories = getVariablesByCategory(collection.variables);

              return (
                <div key={collection.name} className="collection-section">
                  <div
                    className="collection-header"
                    onClick={() => toggleCollection(collection.name)}
                  >
                    <span
                      className={`expand-icon ${
                        isCollectionExpanded ? "expanded" : ""
                      }`}
                    >
                      ▶
                    </span>
                    <h3>{collection.name}</h3>
                    <span className="variable-count">
                      ({collection.variables.length})
                    </span>
                  </div>

                  {isCollectionExpanded && (
                    <div className="collection-content">
                      {categories.map(([categoryName, categoryVars]) => {
                        const categoryKey = `${collection.name}-${categoryName}`;
                        const isCategoryExpanded = expandedCategories.has(
                          categoryKey
                        );

                        return (
                          <div key={categoryKey} className="category-section">
                            <div
                              className="category-header"
                              onClick={() => toggleCategory(categoryKey)}
                            >
                              <span
                                className={`expand-icon ${
                                  isCategoryExpanded ? "expanded" : ""
                                }`}
                              >
                                ▶
                              </span>
                              <span className="category-name">
                                {categoryName}
                              </span>
                              <span className="variable-count">
                                ({categoryVars.length})
                              </span>
                            </div>

                            {isCategoryExpanded && (
                              <div className="variables-list">
                                {categoryVars.map(variable => (
                                  <div
                                    key={variable.id}
                                    className="variable-item"
                                    title={`Click to view ${variable.name} in Figma's variables panel`}
                                    style={{ cursor: "pointer" }}
                                    onClick={() => {
                                      parent.postMessage(
                                        {
                                          pluginMessage: {
                                            type: "navigate-to-variable",
                                            variableId: variable.id,
                                            variableName: variable.name
                                          }
                                        },
                                        "*"
                                      );
                                    }}
                                  >
                                    <div className="variable-info">
                                      <span className="variable-type-icon">
                                        {getVariableTypeIcon(
                                          variable.resolvedType
                                        )}
                                      </span>
                                      <div className="variable-details">
                                        <span className="variable-name">
                                          {variable.name.split("/").pop()}
                                        </span>
                                        <span className="variable-path">
                                          {variable.name}
                                        </span>
                                      </div>
                                      {getVariableValueDisplay(variable)}
                                    </div>

                                    <div className="variable-actions">
                                      <div
                                        className="variable-info"
                                        style={{
                                          fontSize: "10px",
                                          color: "#666"
                                        }}
                                      >
                                        Click to view in Figma
                                      </div>
                                    </div>
                                  </div>
                                ))}
                              </div>
                            )}
                          </div>
                        );
                      })}
                    </div>
                  )}
                </div>
              );
            })
          )}
        </div>

        {variables.length > 0 && (
          <div className="variable-picker-footer">
            <p>{variables.length} variables from Elara Design System</p>
          </div>
        )}
      </div>
    </div>
  );
};

export default VariablePicker;
