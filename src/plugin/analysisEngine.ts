// Simple, working Analysis Engine for Design System Usage
// Minimal implementation to avoid array length errors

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

// Simple comparison functions
function compareStyles(
  currentStyles: any[],
  libraryStyles: any[]
): CategoryAnalysis {
  console.log("=== STYLE ANALYSIS ===");

  let used = 0;
  let total = 0;
  let usedItems = [];
  let outsideItems = [];

  try {
    if (currentStyles) {
      total = currentStyles.length;

      for (let i = 0; i < currentStyles.length; i++) {
        const style = currentStyles[i];
        if (!style) continue;

        let isDesignSystem = false;

        // Simple key matching
        if (style.key && libraryStyles) {
          for (let j = 0; j < libraryStyles.length; j++) {
            const libStyle = libraryStyles[j];
            if (libStyle && libStyle.key === style.key) {
              isDesignSystem = true;
              break;
            }
          }
        }

        if (isDesignSystem) {
          used++;
          usedItems.push({
            ...style,
            nodeId: style.nodeId || style.id,
            type: style.type || "STYLE"
          });
        } else {
          // Enhanced violation info for styles
          outsideItems.push({
            ...style,
            nodeId: style.nodeId || style.id,
            type: style.type || "STYLE",
            elementName: style.nodeName || style.name || "Unnamed Style",
            currentValue: style.name || "Custom Style",
            suggestion: "Replace with design system style",
            category: "style",
            reason: "Not from design system - consider using approved style",
            violationType: "custom-style"
          });
        }
      }
    }
  } catch (error) {
    console.error("Error in style analysis:", error);
  }

  const percentage = total > 0 ? (used / total) * 100 : 0;

  return {
    used,
    total,
    percentage,
    unused: [],
    usedItems,
    outsideItems
  };
}

function compareComponents(
  currentComponents: any[],
  libraryComponents: any[]
): CategoryAnalysis {
  console.log("=== 🔄 COMPONENT MODIFICATION ANALYSIS ===");
  console.log(`Current components to analyze: ${currentComponents.length}`);
  console.log(
    `Library components to compare against: ${libraryComponents.length}`
  );
  console.log("🎯 Detecting modified design system components");

  // Log all current component names for debugging
  console.log("📋 Current components found:");
  currentComponents.forEach((comp, i) => {
    console.log(
      `  ${i + 1}. "${comp?.name || "Unnamed"}" (Type: ${comp?.type ||
        "Unknown"})`
    );
  });

  let used = 0;
  let total = 0;
  let usedItems = [];
  let outsideItems = []; // This will now represent modified components

  try {
    if (currentComponents) {
      total = currentComponents.length;

      for (let i = 0; i < currentComponents.length; i++) {
        const component = currentComponents[i];
        if (!component) continue;

        let isDesignSystem = false;
        let isModified = false;
        let matchedLibraryComponent = null;
        const componentName = component.name || "";
        const compNameLower = componentName.toLowerCase();

        console.log(`🔍 Analyzing component: "${componentName}"`);

        // STEP 1: Find matching design system component by key or name
        const compKey = component.key || component.mainComponentKey;

        // Key matching first
        if (compKey && libraryComponents) {
          for (let j = 0; j < libraryComponents.length; j++) {
            const libComp = libraryComponents[j];
            if (libComp && libComp.key === compKey) {
              isDesignSystem = true;
              matchedLibraryComponent = libComp;
              console.log(`✅ KEY MATCH: "${componentName}" matched by key`);
              break;
            }
          }
        }

        // Name matching if no key match
        if (!isDesignSystem && libraryComponents) {
          for (let j = 0; j < libraryComponents.length; j++) {
            const libComp = libraryComponents[j];
            if (libComp && libComp.name) {
              const libName = libComp.name.toLowerCase();

              if (
                compNameLower === libName ||
                compNameLower.includes("elara") ||
                libName.includes("elara") ||
                (compNameLower.includes("navigation") &&
                  libName.includes("navigation")) ||
                (compNameLower.includes("navbar") && libName.includes("navbar"))
              ) {
                isDesignSystem = true;
                matchedLibraryComponent = libComp;
                console.log(
                  `✅ NAME MATCH: "${componentName}" matches "${libComp.name}"`
                );
                break;
              }
            }
          }
        }

        // STEP 2: Check for modifications if it's a design system component
        if (isDesignSystem && matchedLibraryComponent) {
          // Check if the component has been modified (detached/overrides)
          const hasOverrides =
            component.overrides && Object.keys(component.overrides).length > 0;
          const isDetached =
            component.mainComponent === null ||
            component.mainComponent === undefined;

          // Check for style differences (simplified check)
          const hasStyleChanges =
            component.fills !== matchedLibraryComponent.fills ||
            component.strokes !== matchedLibraryComponent.strokes ||
            component.effects !== matchedLibraryComponent.effects;

          if (hasOverrides || isDetached || hasStyleChanges) {
            isModified = true;
            console.log(
              `🔄 MODIFIED: "${componentName}" is a design system component but has been modified`
            );
          }
        }

        // STEP 3: Handle SPOC containers and custom frames (skip modification check)
        const isSPOCContainer =
          compNameLower.startsWith("spoc-") ||
          compNameLower.startsWith("spoc ") ||
          compNameLower.includes("spoc-") ||
          /spoc[-\s]?\d+/i.test(componentName) ||
          compNameLower === "spoc" ||
          componentName.match(/^SPOC[-\s]?\d+$/i);

        if (component.isCustomFrame || isSPOCContainer) {
          // Skip SPOC containers and custom frames - they're not design system components
          console.log(
            `⏭️ SKIPPING: "${componentName}" - SPOC/Custom frame (not design system)`
          );
          continue;
        }

        // STEP 4: Categorize the component
        if (isDesignSystem && !isModified) {
          used++;
          usedItems.push({
            ...component,
            nodeId: component.nodeId || component.id,
            type: component.type || "COMPONENT"
          });
          console.log(
            `✅ UNMODIFIED: "${componentName}" using design system component correctly`
          );
        } else if (isDesignSystem && isModified) {
          outsideItems.push({
            ...component,
            nodeId: component.nodeId || component.id,
            type: component.type || "COMPONENT",
            reason: "Design system component has been modified",
            modificationType: "overrides",
            originalComponent: matchedLibraryComponent?.name || "Unknown",
            suggestion:
              "Review modifications or use original design system component"
          });
          console.log(
            `🔄 MODIFIED: "${componentName}" marked as modified design system component`
          );
        }
      }
    }
  } catch (error) {
    console.error("Error in component analysis:", error);
  }

  const percentage = total > 0 ? (used / total) * 100 : 0;

  console.log(`\n=== COMPONENT ANALYSIS COMPLETE ===`);
  console.log(`✅ Unmodified design system components: ${used}`);
  console.log(`🔄 Modified design system components: ${outsideItems.length}`);
  console.log(`📊 Total components analyzed: ${total}`);
  console.log(`📈 Unmodified component usage: ${percentage.toFixed(1)}%`);

  return {
    used,
    total,
    percentage,
    unused: [],
    usedItems,
    outsideItems
  };
}

function compareVariables(
  currentVariables: any[],
  libraryVariables: any[]
): CategoryAnalysis {
  console.log("=== FRAME VARIABLE ANALYSIS ===");
  console.log(`Variables in current frame: ${currentVariables.length}`);
  console.log(`Design system variables available: ${libraryVariables.length}`);

  let usedFromDesignSystem = 0;
  let totalVariablesInFrame = currentVariables.length;
  let usedItems = []; // Variables in frame that are from design system
  let outsideItems = []; // Variables in frame that are outside design system

  try {
    // Analyze only the variables that are actually used in the current frame
    if (currentVariables) {
      for (let i = 0; i < currentVariables.length; i++) {
        const variable = currentVariables[i];
        if (!variable) continue;

        let isDesignSystemVar = false;
        const variableName = variable.name || "";
        const variableKey = variable.key || "";

        console.log(`🔍 Analyzing frame variable: "${variableName}"`);

        // Check if this frame variable matches any design system variable
        if (libraryVariables) {
          for (let j = 0; j < libraryVariables.length; j++) {
            const libVar = libraryVariables[j];
            if (
              libVar &&
              ((variableKey && libVar.key === variableKey) ||
                (variableName &&
                  libVar.name &&
                  variableName.toLowerCase() === libVar.name.toLowerCase()))
            ) {
              isDesignSystemVar = true;
              console.log(
                `✅ DESIGN SYSTEM: "${variableName}" matches design system variable "${libVar.name}"`
              );
              break;
            }
          }
        }

        if (isDesignSystemVar) {
          usedFromDesignSystem++;
          usedItems.push({
            ...variable,
            nodeId: variable.nodeId || variable.id,
            type: "VARIABLE"
          });
        } else {
          outsideItems.push({
            ...variable,
            nodeId: variable.nodeId || variable.id,
            type: "VARIABLE",
            elementName:
              variable.nodeName || variable.name || "Hardcoded Value",
            currentValue: `${variable.value ||
              "Custom value"} (${variable.type || "unknown"})`,
            suggestion: "Replace with design system variable",
            category: "variable",
            reason: "Hardcoded value - should use design system variable",
            violationType: "hardcoded-value"
          });
          console.log(
            `❌ OUTSIDE: "${variableName}" is not from design system`
          );
        }
      }
    }
  } catch (error) {
    console.error("Error in variable analysis:", error);
  }

  const percentage =
    totalVariablesInFrame > 0
      ? (usedFromDesignSystem / totalVariablesInFrame) * 100
      : 0;

  console.log(`\n=== FRAME VARIABLE ANALYSIS COMPLETE ===`);
  console.log(`✅ Variables from design system: ${usedFromDesignSystem}`);
  console.log(`❌ Variables outside design system: ${outsideItems.length}`);
  console.log(`📊 Total variables in frame: ${totalVariablesInFrame}`);
  console.log(`📈 Design system usage in frame: ${percentage.toFixed(1)}%`);

  return {
    used: usedFromDesignSystem,
    total: totalVariablesInFrame,
    percentage,
    unused: [], // Not showing unused design system variables anymore
    usedItems,
    outsideItems
  };
}

function generateRecommendations(analysis: AnalysisResult): string[] {
  const recommendations = [];

  // Product compliance assessment
  if (analysis.overallUsage >= 90) {
    recommendations.push(
      `🎉 Excellent design system compliance (${analysis.overallUsage.toFixed(
        1
      )}%) - this product is well-aligned with your design system`
    );
  } else if (analysis.overallUsage >= 70) {
    recommendations.push(
      `✅ Good design system adoption (${analysis.overallUsage.toFixed(
        1
      )}%) - minor improvements needed`
    );
  } else if (analysis.overallUsage >= 50) {
    recommendations.push(
      `⚠️ Moderate design system adoption (${analysis.overallUsage.toFixed(
        1
      )}%) - significant improvements needed`
    );
  } else {
    recommendations.push(
      `❌ Low design system adoption (${analysis.overallUsage.toFixed(
        1
      )}%) - this product needs major design system alignment`
    );
  }

  // Component-specific recommendations (prioritized)
  if (analysis.categories.components.outsideItems.length > 0) {
    recommendations.push(
      `🔄 ${analysis.categories.components.outsideItems.length} design system components have been modified - review changes to maintain consistency`
    );
  }

  // Style recommendations
  if (analysis.categories.styles.outsideItems.length > 0) {
    recommendations.push(
      `🎨 ${analysis.categories.styles.outsideItems.length} custom styles detected - consider using design system styles`
    );
  }

  // Variable recommendations
  if (analysis.categories.variables.outsideItems.length > 0) {
    recommendations.push(
      `⚙️ ${analysis.categories.variables.outsideItems.length} hardcoded values found - replace with design system variables`
    );
  }

  // Product quality assessment
  const totalViolations =
    analysis.categories.components.outsideItems.length +
    analysis.categories.styles.outsideItems.length +
    analysis.categories.variables.outsideItems.length;

  if (totalViolations === 0 && analysis.overallUsage > 90) {
    recommendations.push(
      `🌟 This product is a design system exemplar - use as reference for other products`
    );
  } else if (totalViolations > 20) {
    recommendations.push(
      `📋 High number of violations (${totalViolations}) - recommend dedicated design system cleanup sprint`
    );
  }

  // Priority actions
  if (analysis.categories.components.percentage < 50) {
    recommendations.push(
      `🚨 Priority: Focus on component modifications first - ${analysis.categories.components.outsideItems.length} modified design system components need review`
    );
  }

  return recommendations;
}

// Main analysis function - SIMPLIFIED
export function analyzeDesignSystemUsage(
  currentFile: any,
  savedLibrary: any
): AnalysisResult {
  console.log("=== STARTING DESIGN SYSTEM ANALYSIS ===");

  try {
    // Safe defaults
    const safeCurrentFile = currentFile || {};
    const safeSavedLibrary = savedLibrary || {};

    // Get data arrays safely
    const currentComponents = safeCurrentFile.components || [];
    const currentStyles = [];
    const currentVariables = safeCurrentFile.variables || [];

    // Combine all styles safely
    const fills = safeCurrentFile.fills || [];
    const text = safeCurrentFile.text || [];
    const effects = safeCurrentFile.effects || [];
    const strokes = safeCurrentFile.strokes || [];

    // Manual combination to avoid spread operator
    for (let i = 0; i < fills.length; i++) {
      if (fills[i]) currentStyles.push(fills[i]);
    }
    for (let i = 0; i < text.length; i++) {
      if (text[i]) currentStyles.push(text[i]);
    }
    for (let i = 0; i < effects.length; i++) {
      if (effects[i]) currentStyles.push(effects[i]);
    }
    for (let i = 0; i < strokes.length; i++) {
      if (strokes[i]) currentStyles.push(strokes[i]);
    }

    // Get library data safely
    const libraryComponents = safeSavedLibrary.components || [];
    const libraryStyles = [];
    const libraryVariables = safeSavedLibrary.variables || [];

    // Combine library styles safely
    const libFills = safeSavedLibrary.fills || [];
    const libText = safeSavedLibrary.text || [];
    const libEffects = safeSavedLibrary.effects || [];

    for (let i = 0; i < libFills.length; i++) {
      if (libFills[i]) libraryStyles.push(libFills[i]);
    }
    for (let i = 0; i < libText.length; i++) {
      if (libText[i]) libraryStyles.push(libText[i]);
    }
    for (let i = 0; i < libEffects.length; i++) {
      if (libEffects[i]) libraryStyles.push(libEffects[i]);
    }

    console.log(
      `Current: ${currentComponents.length} components, ${currentStyles.length} styles, ${currentVariables.length} variables`
    );
    console.log(
      `Library: ${libraryComponents.length} components, ${libraryStyles.length} styles, ${libraryVariables.length} variables`
    );

    // Run analyses
    const componentsAnalysis = compareComponents(
      currentComponents,
      libraryComponents
    );
    const stylesAnalysis = compareStyles(currentStyles, libraryStyles);
    const variablesAnalysis = compareVariables(
      currentVariables,
      libraryVariables
    );

    // Calculate overall usage
    let totalElements =
      componentsAnalysis.total + stylesAnalysis.total + variablesAnalysis.total;
    let totalUsed =
      componentsAnalysis.used + stylesAnalysis.used + variablesAnalysis.used;
    let overallUsage =
      totalElements > 0 ? (totalUsed / totalElements) * 100 : 0;

    // Populate detailed violations for comprehensive analysis
    const componentViolations = componentsAnalysis.outsideItems.map(
      component => ({
        nodeId: component.nodeId || component.id,
        elementName: component.name || "Unnamed Component",
        name: component.name,
        type: component.type || "COMPONENT",
        currentValue: `Modified ${component.originalComponent ||
          "design system component"}`,
        suggestion:
          component.suggestion ||
          "Review modifications or use original design system component",
        category: "component",
        reason: component.reason || "Design system component has been modified",
        violationType: "modified-design-system-component",
        modificationType: component.modificationType || "overrides",
        originalComponent: component.originalComponent || "Unknown"
      })
    );

    // Enhanced style violations - separate hardcoded colors from regular styles
    const styleViolations = [];
    const colorViolations = [];

    stylesAnalysis.outsideItems.forEach(style => {
      if (
        style.isHardcoded &&
        (style.name?.includes("Fill") || style.name?.includes("Stroke"))
      ) {
        // This is a hardcoded color - add to color violations
        colorViolations.push({
          nodeId: style.nodeId || style.id,
          elementName:
            style.elementName ||
            style.nodeName ||
            "Element with hardcoded color",
          currentValue: style.name || "Hardcoded Color",
          suggestion: "Use design system color variable",
          category: style.name?.includes("Fill") ? "fill" : "stroke",
          violationType: "hardcoded-color",
          reason: "Using hardcoded color instead of design system variable",
          hexValue: style.paint?.color
            ? `rgb(${Math.round(
                (style.paint.color.r || 0) * 255
              )}, ${Math.round((style.paint.color.g || 0) * 255)}, ${Math.round(
                (style.paint.color.b || 0) * 255
              )})`
            : "#unknown"
        });
      } else {
        // Regular style violation
        styleViolations.push({
          nodeId: style.nodeId || style.id,
          elementName: style.elementName || style.name || "Custom Style",
          currentValue: style.currentValue || style.name || "Custom Style",
          suggestion: style.suggestion || "Replace with design system style",
          category: "style",
          violationType: style.violationType || "custom-style",
          reason: style.reason || "Not from design system"
        });
      }
    });

    // Create variable violations from outside items
    const variableViolations = variablesAnalysis.outsideItems.map(variable => ({
      nodeId: variable.nodeId || variable.id,
      elementName: variable.elementName || variable.name || "Hardcoded Value",
      currentValue:
        variable.currentValue || `${variable.value} (${variable.type})`,
      suggestion: variable.suggestion || "Replace with design system variable",
      category: "variable",
      violationType: variable.violationType || "hardcoded-value",
      reason: variable.reason || "Should use design system variable"
    }));

    const result: AnalysisResult = {
      designSystemLibrary: safeSavedLibrary.name || "Design System",
      overallUsage: Math.round(overallUsage * 10) / 10,
      categories: {
        components: componentsAnalysis,
        styles: stylesAnalysis,
        variables: variablesAnalysis
      },
      outsideDesignSystem: {
        components: componentsAnalysis.outsideItems.length,
        styles: stylesAnalysis.outsideItems.length,
        variables: variablesAnalysis.outsideItems.length
      },
      outsideElements: {
        components: componentsAnalysis.outsideItems,
        styles: stylesAnalysis.outsideItems,
        variables: variablesAnalysis.outsideItems,
        hardcodedValues: [],
        violations: {
          components: componentViolations,
          styles: styleViolations,
          variables: variableViolations,
          colors: colorViolations, // Hardcoded colors (fills/strokes) not using theme variables
          typography: [], // Additional hardcoded typography from scan-design-system-violations
          effects: [] // Additional hardcoded effects from scan-design-system-violations
        }
      },
      recommendations: []
    };

    result.recommendations = generateRecommendations(result);

    console.log(`=== ANALYSIS COMPLETE ===`);
    console.log(`Overall Usage: ${result.overallUsage}%`);
    console.log(
      `Components: ${componentsAnalysis.percentage.toFixed(1)}% (${
        componentsAnalysis.outsideItems.length
      } outside)`
    );
    console.log(
      `Styles: ${stylesAnalysis.percentage.toFixed(1)}% (${
        stylesAnalysis.outsideItems.length
      } outside)`
    );
    console.log(
      `Variables: ${variablesAnalysis.percentage.toFixed(1)}% (${
        variablesAnalysis.outsideItems.length
      } outside)`
    );

    // Detailed violation logging
    console.log(`=== MODIFICATIONS DETECTED ===`);
    console.log(`🔄 Modified components: ${componentViolations.length}`);
    componentViolations.forEach((comp, i) => {
      if (i < 3)
        console.log(
          `  ${i + 1}. ${comp.elementName} (modified from ${
            comp.originalComponent
          })`
        );
    });

    console.log(`🎨 Color violations: ${colorViolations.length}`);
    colorViolations.forEach((color, i) => {
      if (i < 3)
        console.log(
          `  ${i + 1}. ${color.currentValue} on ${color.elementName}`
        );
    });

    console.log(`📝 Style violations: ${styleViolations.length}`);
    console.log(`⚙️ Variable violations: ${variableViolations.length}`);

    return result;
  } catch (error) {
    console.error("❌ Error in analysis:", error);

    // Return safe fallback
    return {
      designSystemLibrary: "Error",
      overallUsage: 0,
      categories: {
        components: {
          used: 0,
          total: 0,
          percentage: 0,
          unused: [],
          usedItems: [],
          outsideItems: []
        },
        styles: {
          used: 0,
          total: 0,
          percentage: 0,
          unused: [],
          usedItems: [],
          outsideItems: []
        },
        variables: {
          used: 0,
          total: 0,
          percentage: 0,
          unused: [],
          usedItems: [],
          outsideItems: []
        }
      },
      outsideDesignSystem: { components: 0, styles: 0, variables: 0 },
      outsideElements: {
        components: [],
        styles: [],
        variables: [],
        hardcodedValues: [],
        violations: {
          components: [],
          styles: [],
          variables: [],
          colors: [],
          typography: [],
          effects: []
        }
      },
      recommendations: [`Analysis failed: ${error.message || "Unknown error"}`]
    };
  }
}
