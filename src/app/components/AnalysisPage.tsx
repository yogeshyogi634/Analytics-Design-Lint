import * as React from "react";
import { motion } from "framer-motion/dist/framer-motion";
import "../styles/analysis.css";

interface AnalysisResult {
  designSystemLibrary: string;
  overallUsage: number;
  categories: {
    styles: CategoryAnalysis;
    components: CategoryAnalysis;
    variables: CategoryAnalysis;
  };
  outsideDesignSystem: {
    styles: number;
    components: number;
    variables: number;
  };
  outsideElements: {
    components: any[];
    styles: any[];
    variables: any[];
    hardcodedValues: any[];
    violations: {
      colors: any[];
      typography: any[];
      effects: any[];
      components: any[];
      styles: any[];
      variables: any[];
    };
  };
  recommendations: string[];
}

interface CategoryAnalysis {
  used: number;
  total: number;
  percentage: number;
  unused: any[];
  usedItems: any[];
  outsideItems: any[];
}

const AnalysisPage = () => {
  const [
    analysisResult,
    setAnalysisResult
  ] = React.useState<AnalysisResult | null>(null);
  const [isLoading, setIsLoading] = React.useState(false);
  const [error, setError] = React.useState<string>("");
  const [expandedSection, setExpandedSection] = React.useState<string>("");
  const [availableLibraries, setAvailableLibraries] = React.useState<
    { name: string; index: number }[]
  >([]);
  const [selectedLibraryIndex, setSelectedLibraryIndex] = React.useState<
    number
  >(0);
  const [isScanning, setIsScanning] = React.useState(false);
  const [componentNotes, setComponentNotes] = React.useState<{
    [key: string]: string;
  }>({});
  const [showDetailedList, setShowDetailedList] = React.useState(false);

  React.useEffect(() => {
    // Listen for analysis results from the plugin
    const handleMessage = (event: MessageEvent) => {
      const { type, result, message, availableLibraries } =
        event.data.pluginMessage || {};

      if (type === "analysis-complete") {
        setAnalysisResult(result || null);
        setIsLoading(false);
        setError("");
        if (availableLibraries && Array.isArray(availableLibraries)) {
          setAvailableLibraries(availableLibraries);
        }
      } else if (type === "analysis-error") {
        setError(message);
        setIsLoading(false);
        setAnalysisResult(null);
      } else if (type === "libraries-loaded") {
        if (availableLibraries && Array.isArray(availableLibraries)) {
          setAvailableLibraries(availableLibraries);
        }
      } else if (type === "design-system-violations") {
        // Hardcoded values are now included in analysis results
        setIsScanning(false);
      }
    };

    window.addEventListener("message", handleMessage);

    // Request available libraries on component mount
    parent.postMessage(
      {
        pluginMessage: { type: "get-available-libraries" }
      },
      "*"
    );

    return () => window.removeEventListener("message", handleMessage);
  }, []);

  const startAnalysis = () => {
    setIsLoading(true);
    setError("");
    setAnalysisResult(null);

    parent.postMessage(
      {
        pluginMessage: {
          type: "analyze-design-system-usage",
          libraryIndex: selectedLibraryIndex
        }
      },
      "*"
    );
  };

  const scanForHardcodedValues = () => {
    setIsScanning(true);
    parent.postMessage(
      {
        pluginMessage: { type: "scan-design-system-violations" }
      },
      "*"
    );
  };

  const navigateToElement = (nodeId: string, elementName: string) => {
    parent.postMessage(
      {
        pluginMessage: {
          type: "navigate-to-element",
          nodeId: nodeId,
          elementName: elementName
        }
      },
      "*"
    );
  };

  const updateComponentNote = (componentId: string, note: string) => {
    setComponentNotes(prev => ({
      ...prev,
      [componentId]: note
    }));
  };

  const exportComponentsList = () => {
    const components =
      analysisResult?.outsideElements?.violations?.components || [];
    let exportText = `Modified Design System Components (${components.length} total)\n\n`;

    components.forEach((component, index) => {
      exportText += `${index + 1}. ${component?.name || "Unnamed"}\n`;
      const note = componentNotes[component?.nodeId || component?.id] || "";
      if (note) {
        exportText += `   Note: ${note}\n`;
      }
      exportText += `   Suggested Action: ${component?.suggestion ||
        "Review modifications or use original design system component"}\n`;
      if (component?.originalComponent) {
        exportText += `   Original Component: ${component.originalComponent}\n`;
      }
      exportText += "\n";
    });

    // Copy to clipboard
    navigator.clipboard.writeText(exportText).then(() => {
      alert("Components list copied to clipboard!");
    });
  };

  const CircularProgress = ({
    percentage,
    size = 120,
    strokeWidth = 8
  }: {
    percentage: number;
    size?: number;
    strokeWidth?: number;
  }) => {
    const radius = (size - strokeWidth) / 2;
    const circumference = radius * 2 * Math.PI;
    const offset = circumference - (percentage / 100) * circumference;

    return (
      <div className="circular-progress" style={{ width: size, height: size }}>
        <svg width={size} height={size}>
          <circle
            className="progress-ring-bg"
            stroke="#e6e6e6"
            strokeWidth={strokeWidth}
            fill="transparent"
            r={radius}
            cx={size / 2}
            cy={size / 2}
          />
          <motion.circle
            className="progress-ring"
            stroke="#3b82f6"
            strokeWidth={strokeWidth}
            fill="transparent"
            r={radius}
            cx={size / 2}
            cy={size / 2}
            style={{
              strokeDasharray: circumference,
              strokeDashoffset: offset,
              strokeLinecap: "round",
              transform: "rotate(-90deg)",
              transformOrigin: `${size / 2}px ${size / 2}px`
            }}
            initial={{ strokeDashoffset: circumference }}
            animate={{ strokeDashoffset: offset }}
            transition={{ duration: 1, ease: "easeOut" }}
          />
        </svg>
        <div className="progress-text">
          <span className="progress-percentage">{Math.round(percentage)}%</span>
        </div>
      </div>
    );
  };

  const CategoryCard = ({
    title,
    analysis,
    icon,
    color
  }: {
    title: string;
    analysis: CategoryAnalysis;
    icon: string;
    color: string;
  }) => {
    const isExpanded = expandedSection === title.toLowerCase();
    const isVariables = title.toLowerCase() === "variables";

    return (
      <motion.div
        className="category-card"
        whileHover={{ scale: 1.02 }}
        transition={{ duration: 0.2 }}
      >
        <div
          className="category-header"
          onClick={() =>
            setExpandedSection(isExpanded ? "" : title.toLowerCase())
          }
        >
          <div className="category-title">
            <span className="category-icon" style={{ color }}>
              {icon}
            </span>
            <h3>{title}</h3>
          </div>
          <div className="category-stats">
            <span className="usage-fraction">
              {analysis.used}/{analysis.total}
            </span>
            <span
              className={`usage-percentage ${
                analysis.percentage >= 70
                  ? "high"
                  : analysis.percentage >= 40
                  ? "medium"
                  : "low"
              }`}
            >
              {Math.round(analysis.percentage)}%
            </span>
            <span className="expand-icon">{isExpanded ? "▼" : "▶"}</span>
          </div>
        </div>

        {isExpanded && (
          <motion.div
            className="category-details"
            initial={{ height: 0, opacity: 0 }}
            animate={{ height: "auto", opacity: 1 }}
            exit={{ height: 0, opacity: 0 }}
            transition={{ duration: 0.3 }}
          >
            <div className="details-section">
              <h4>
                {isVariables
                  ? "✅ From Design System"
                  : "✅ Unmodified Components"}{" "}
                ({analysis.used})
              </h4>
              <ul className="items-list">
                {(analysis.usedItems || [])
                  .slice(0, 5)
                  .map((item: any, index: number) => (
                    <li key={index} className="item used">
                      {item?.name || "Unnamed"}
                    </li>
                  ))}
                {(analysis.usedItems || []).length > 5 && (
                  <li className="item-more">
                    +{(analysis.usedItems || []).length - 5} more
                  </li>
                )}
              </ul>
            </div>

            {!isVariables && (analysis.outsideItems || []).length > 0 && (
              <div className="details-section">
                <h4>
                  🔄 Modified Components ({(analysis.outsideItems || []).length}
                  )
                </h4>
                <ul className="items-list">
                  {(analysis.outsideItems || [])
                    .slice(0, 10)
                    .map((item: any, index: number) => (
                      <li
                        key={index}
                        className="item outside clickable"
                        onClick={() => {
                          if (item?.nodeId || item?.id) {
                            navigateToElement(
                              item.nodeId || item.id,
                              item?.name || "Unnamed"
                            );
                          }
                        }}
                        style={{
                          cursor:
                            item?.nodeId || item?.id ? "pointer" : "default"
                        }}
                        title={`Click to navigate to ${item?.name ||
                          "Unnamed"} in Figma`}
                      >
                        <span className="item-name">
                          {item?.name || "Unnamed"}
                        </span>
                        <span className="item-type">{item?.type || title}</span>
                        {(item?.nodeId || item?.id) && (
                          <span className="nav-icon">→</span>
                        )}
                      </li>
                    ))}
                  {(analysis.outsideItems || []).length > 10 && (
                    <li className="item-more">
                      +{(analysis.outsideItems || []).length - 10} more
                    </li>
                  )}
                </ul>
                <div className="fix-actions">
                  <button
                    className="scan-hardcoded-btn"
                    onClick={scanForHardcodedValues}
                    disabled={isScanning}
                  >
                    {isScanning
                      ? "🔍 Scanning..."
                      : "🔍 Scan for Hardcoded Values"}
                  </button>
                  <span className="fix-hint">
                    Find elements using manual values instead of design system
                  </span>
                </div>
              </div>
            )}

            {isVariables && (analysis.outsideItems || []).length > 0 && (
              <div className="details-section">
                <h4>
                  ❌ Outside Design System (
                  {(analysis.outsideItems || []).length})
                </h4>
                <ul className="items-list">
                  {(analysis.outsideItems || [])
                    .slice(0, 10)
                    .map((item: any, index: number) => (
                      <li
                        key={index}
                        className="item outside clickable"
                        onClick={() => {
                          if (item?.nodeId || item?.id) {
                            navigateToElement(
                              item.nodeId || item.id,
                              item?.elementName || "Hardcoded Value"
                            );
                          }
                        }}
                        style={{
                          cursor:
                            item?.nodeId || item?.id ? "pointer" : "default"
                        }}
                        title={`Click to navigate to ${item?.elementName ||
                          "Hardcoded Value"} in Figma`}
                      >
                        <span className="item-name">
                          {item?.elementName || item?.name || "Hardcoded Value"}
                        </span>
                        <span className="item-type">
                          {item?.currentValue || "Unknown Value"}
                        </span>
                        {(item?.nodeId || item?.id) && (
                          <span className="nav-icon">→</span>
                        )}
                      </li>
                    ))}
                  {(analysis.outsideItems || []).length > 10 && (
                    <li className="item-more">
                      +{(analysis.outsideItems || []).length - 10} more
                    </li>
                  )}
                </ul>
              </div>
            )}
          </motion.div>
        )}
      </motion.div>
    );
  };

  if (isLoading) {
    return (
      <div className="analysis-wrapper">
        <div className="analysis-loading">
          <div className="loading-spinner"></div>
          <p>Analyzing design system usage...</p>
        </div>
      </div>
    );
  }

  if (error) {
    return (
      <div className="analysis-wrapper">
        <div className="analysis-error">
          <h3>Analysis Error</h3>
          <p>{error}</p>
          <button onClick={startAnalysis} className="retry-button">
            Try Again
          </button>
        </div>
      </div>
    );
  }

  if (!analysisResult) {
    return (
      <div className="analysis-wrapper">
        <div className="analysis-empty">
          <div className="empty-state">
            <h3>Design System Usage Analysis</h3>
            <p>
              Analyze how much of your saved design system is being used in the
              current file.
            </p>

            {(availableLibraries || []).length > 0 && (
              <div className="library-selector">
                <label htmlFor="library-select">
                  Choose design system to compare against:
                </label>
                <select
                  id="library-select"
                  value={selectedLibraryIndex}
                  onChange={e =>
                    setSelectedLibraryIndex(parseInt(e.target.value) || 0)
                  }
                  className="library-dropdown"
                >
                  {(availableLibraries || []).map((library, index) => (
                    <option key={index} value={index}>
                      {library?.name || `Library ${index + 1}`}
                    </option>
                  ))}
                </select>
              </div>
            )}

            <button
              onClick={startAnalysis}
              className="analyze-button"
              disabled={(availableLibraries || []).length === 0}
            >
              {(availableLibraries || []).length === 0
                ? "No Libraries Found"
                : "Start Analysis"}
            </button>

            {(availableLibraries || []).length === 0 && (
              <p className="no-libraries-hint">
                Save a design system library first in the Library tab before
                analyzing.
              </p>
            )}
          </div>
        </div>
      </div>
    );
  }

  return (
    <div className="analysis-wrapper">
      <div className="analysis-header ">
        <h2>Design System Analysis</h2>
        <p>
          Comparing against:{" "}
          <strong>{analysisResult.designSystemLibrary}</strong>
        </p>

        {(availableLibraries || []).length > 1 && (
          <div className="library-selector">
            <label htmlFor="library-select-header">Switch design system:</label>
            <select
              id="library-select-header"
              value={selectedLibraryIndex}
              onChange={e =>
                setSelectedLibraryIndex(parseInt(e.target.value) || 0)
              }
              className="library-dropdown"
            >
              {(availableLibraries || []).map((library, index) => (
                <option key={index} value={index}>
                  {library?.name || `Library ${index + 1}`}
                </option>
              ))}
            </select>
          </div>
        )}

        <button onClick={startAnalysis} className="refresh-analysis">
          Refresh Analysis
        </button>
      </div>

      <div className="overall-usage">
        <div className="usage-summary">
          <CircularProgress percentage={analysisResult?.overallUsage || 0} />
          <div className="usage-details">
            <h3>Product Compliance Score</h3>
            <p className="usage-description">
              This product is{" "}
              <strong>{(analysisResult?.overallUsage || 0).toFixed(1)}%</strong>{" "}
              compliant with your design system
            </p>
            <div className="compliance-status">
              {(analysisResult?.overallUsage || 0) >= 90 ? (
                <span className="status excellent">🎉 Excellent</span>
              ) : (analysisResult?.overallUsage || 0) >= 70 ? (
                <span className="status good">✅ Good</span>
              ) : (analysisResult?.overallUsage || 0) >= 50 ? (
                <span className="status moderate">⚠️ Moderate</span>
              ) : (
                <span className="status poor">❌ Needs Improvement</span>
              )}
            </div>
          </div>
        </div>
      </div>

      {/* PRODUCT ANALYSIS SUMMARY */}
      <div className="product-summary">
        <h3>📊 Product Analysis Summary</h3>
        <div className="summary-grid">
          <div className="summary-stat components-stat">
            <div className="stat-header">
              <span className="stat-icon">🧩</span>
              <span className="stat-title">Components</span>
            </div>
            <div className="stat-value">
              <span className="main-number">
                {analysisResult?.categories?.components?.used || 0}
              </span>
              <span className="secondary-number">
                /{analysisResult?.categories?.components?.total || 0}
              </span>
            </div>
            <div className="stat-status">
              {(analysisResult?.categories?.components?.outsideItems || [])
                .length === 0 ? (
                <span className="status-good">Unmodified ✓</span>
              ) : (
                <span className="status-warn">
                  {
                    (analysisResult?.categories?.components?.outsideItems || [])
                      .length
                  }{" "}
                  modified
                </span>
              )}
            </div>
          </div>

          {/* <div className="summary-stat styles-stat">
            <div className="stat-header">
              <span className="stat-icon">🎨</span>
              <span className="stat-title">Styles</span>
            </div>
            <div className="stat-value">
              <span className="main-number">
                {analysisResult?.categories?.styles?.used || 0}
              </span>
              <span className="secondary-number">
                /{analysisResult?.categories?.styles?.total || 0}
              </span>
            </div>
            <div className="stat-status">
              {(analysisResult?.categories?.styles?.percentage || 0) >= 70 ? (
                <span className="status-good">Standardized ✓</span>
              ) : (
                <span className="status-warn">
                  {
                    (analysisResult?.categories?.styles?.outsideItems || [])
                      .length
                  }{" "}
                  custom styles
                </span>
              )}
            </div>
          </div> */}

          <div className="summary-stat variables-stat">
            <div className="stat-header">
              <span className="stat-icon">⚙️</span>
              <span className="stat-title">Variables</span>
            </div>
            <div className="stat-value">
              <span className="main-number">
                {analysisResult?.categories?.variables?.used || 0}
              </span>
              <span className="secondary-number">
                /{analysisResult?.categories?.variables?.total || 0}
              </span>
            </div>
            <div className="stat-status">
              {(analysisResult?.categories?.variables?.percentage || 0) >=
              70 ? (
                <span className="status-good">Token-based ✓</span>
              ) : (
                <span className="status-warn">
                  {
                    (analysisResult?.categories?.variables?.outsideItems || [])
                      .length
                  }{" "}
                  hardcoded
                </span>
              )}
            </div>
          </div>
        </div>

        <div className="priority-actions">
          {(analysisResult?.categories?.components?.outsideItems || []).length >
            0 && (
            <div className="priority-item">
              <span className="priority-badge">High Priority</span>
              <span>
                Review{" "}
                {
                  (analysisResult?.categories?.components?.outsideItems || [])
                    .length
                }{" "}
                modified design system components
              </span>
            </div>
          )}
          {/* {(analysisResult?.categories?.styles?.outsideItems || []).length >
            5 && (
            <div className="priority-item">
              <span className="priority-badge">Medium Priority</span>
              <span>
                Standardize{" "}
                {
                  (analysisResult?.categories?.styles?.outsideItems || [])
                    .length
                }{" "}
                custom styles
              </span>
            </div>
          )} */}
        </div>
      </div>

      <div className="categories-grid">
        {/* PRIORITIZE COMPONENTS FIRST */}
        <CategoryCard
          title="Components"
          analysis={
            analysisResult?.categories?.components || {
              used: 0,
              total: 0,
              percentage: 0,
              unused: [],
              usedItems: [],
              outsideItems: []
            }
          }
          icon="🧩"
          color="#3b82f6"
        />
        {/* <CategoryCard
          title="Styles"
          analysis={
            analysisResult?.categories?.styles || {
              used: 0,
              total: 0,
              percentage: 0,
              unused: [],
              usedItems: [],
              outsideItems: []
            }
          }
          icon="🎨"
          color="#f59e0b"
        /> */}
        <CategoryCard
          title="Variables"
          analysis={
            analysisResult?.categories?.variables || {
              used: 0,
              total: 0,
              percentage: 0,
              unused: [],
              usedItems: [],
              outsideItems: []
            }
          }
          icon="⚙️"
          color="#10b981"
        />
      </div>

      {(analysisResult?.recommendations || []).length > 0 && (
        <div className="recommendations">
          <h3>📈 Recommendations</h3>
          <ul className="recommendations-list">
            {(analysisResult?.recommendations || []).map(
              (recommendation, index) => (
                <li key={index} className="recommendation">
                  {recommendation || "No recommendation available"}
                </li>
              )
            )}
          </ul>
        </div>
      )}

      <div className="outside-system-summary">
        <h3>Elements Outside Design System</h3>
        <div className="outside-grid">
          {/* PRIORITIZE COMPONENTS FIRST */}
          <div className="outside-item priority">
            <span className="outside-count">
              {analysisResult?.outsideDesignSystem?.components || 0}
            </span>
            <span className="outside-label">Components</span>
          </div>
          {/* <div className="outside-item">
            <span className="outside-count">
              {analysisResult?.outsideDesignSystem?.styles || 0}
            </span>
            <span className="outside-label">Styles</span>
          </div> */}
          <div className="outside-item">
            <span className="outside-count">
              {analysisResult?.outsideDesignSystem?.variables || 0}
            </span>
            <span className="outside-label">Variables</span>
          </div>
        </div>
      </div>

      {/* MODIFIED DESIGN SYSTEM COMPONENTS - FOCUS AREA */}
      {(analysisResult?.outsideElements?.violations?.components || []).length >
        0 && (
        <div className="components-outside-section">
          <div className="components-header">
            <h3>🔄 Modified Design System Components</h3>
            <div className="components-actions">
              <button
                className="toggle-detailed-btn"
                onClick={() => setShowDetailedList(!showDetailedList)}
              >
                {showDetailedList ? "📋 Hide Details" : "📋 Show Detailed List"}
              </button>
              <button
                className="export-list-btn"
                onClick={exportComponentsList}
                title="Copy components list to clipboard"
              >
                📄 Export List
              </button>
            </div>
          </div>

          <p className="section-description">
            Found{" "}
            <strong>
              {
                (analysisResult?.outsideElements?.violations?.components || [])
                  .length
              }{" "}
              components
            </strong>{" "}
            from your design system that have been modified. Click any component
            to navigate to it in Figma and review the changes.
          </p>

          <div className="violation-list">
            {(
              analysisResult?.outsideElements?.violations?.components || []
            ).map((component, index) => (
              <div
                key={index}
                className="violation-item component-violation clickable"
                onClick={() =>
                  navigateToElement(
                    component?.nodeId || component?.id,
                    component?.name || "Unnamed"
                  )
                }
                title={`Click to navigate to ${component?.name ||
                  "Unnamed"} in Figma`}
              >
                <div className="violation-header">
                  <span className="violation-type">MODIFIED</span>
                  <span className="violation-element">
                    {component?.name || "Unnamed"}
                  </span>
                  <span className="nav-arrow">→</span>
                </div>
                <div className="violation-details">
                  <span className="violation-suggestion">
                    {component?.suggestion ||
                      "Review modifications or use original design system component"}
                  </span>
                  {component?.originalComponent && (
                    <span className="original-component">
                      Original: {component.originalComponent}
                    </span>
                  )}
                </div>
              </div>
            ))}
          </div>

          {/* DETAILED COMPONENTS LIST WITH NOTES */}
          {showDetailedList && (
            <div className="detailed-components-list">
              <h4>📝 Detailed Components List & Notes</h4>
              <p className="detailed-description">
                Track your progress and add notes for each component that needs
                replacement:
              </p>

              <div className="components-table">
                {(
                  analysisResult?.outsideElements?.violations?.components || []
                ).map((component, index) => {
                  const componentId =
                    component?.nodeId || component?.id || `comp-${index}`;
                  return (
                    <div key={componentId} className="component-row">
                      <div className="component-info">
                        <div className="component-number">#{index + 1}</div>
                        <div className="component-details">
                          <div className="component-name">
                            {component?.name || "Unnamed Component"}
                          </div>
                          <div className="component-action">
                            {component?.suggestion ||
                              "Review modifications or use original design system component"}
                          </div>
                          {component?.originalComponent && (
                            <div className="component-original">
                              Original: {component.originalComponent}
                            </div>
                          )}
                        </div>
                        <button
                          className="navigate-btn"
                          onClick={() =>
                            navigateToElement(
                              component?.nodeId || component?.id,
                              component?.name || "Unnamed"
                            )
                          }
                          title="Navigate to component in Figma"
                        >
                          🔍
                        </button>
                      </div>
                      <div className="component-note">
                        <textarea
                          placeholder="Add your notes here (e.g., replacement plan, status, etc.)"
                          value={componentNotes[componentId] || ""}
                          onChange={e =>
                            updateComponentNote(componentId, e.target.value)
                          }
                          className="note-textarea"
                        />
                      </div>
                    </div>
                  );
                })}
              </div>

              <div className="detailed-footer">
                <p>
                  💾 Notes are automatically saved as you type and will be
                  included when you export the list
                </p>
              </div>
            </div>
          )}

          <div className="components-footer">
            <p>
              💡 Click any component above to navigate to it in Figma and review
              the modifications made to the original design system component
            </p>
          </div>
        </div>
      )}

      {/* NO MODIFIED COMPONENTS - SUCCESS STATE */}
      {(analysisResult?.outsideElements?.violations?.components || [])
        .length === 0 &&
        analysisResult && (
          <div className="components-success-section">
            <h3>✅ All Design System Components Unmodified</h3>
            <p className="success-description">
              Great! All design system components in this design are unmodified
              and consistent with your design system. No component modifications
              detected.
            </p>
          </div>
        )}
    </div>
  );
};

export default AnalysisPage;
