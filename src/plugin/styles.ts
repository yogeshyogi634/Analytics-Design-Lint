// Functions for getting styles from files.
async function getLocalPaintStyles() {
  const paintStyles = figma.getLocalPaintStyles();
  const paintStylesData = paintStyles.map(style => ({
    id: style.id,
    name: style.name,
    paint: style.paints[0]
  }));

  console.log("=== PAINT STYLES ===");
  console.log(`Found ${paintStylesData.length} paint styles:`);
  paintStylesData.forEach((style, index) => {
    console.log(`${index + 1}. ${style.name} (ID: ${style.id})`);
  });

  return paintStylesData;
}

async function getLocalTextStyles() {
  const textStyles = figma.getLocalTextStyles();
  const textStylesData = textStyles.map(style => ({
    id: style.id,
    key: style.key,
    name: style.name,
    description: style.description,
    style: {
      fontFamily: style.fontName.family,
      fontStyle: style.fontName.style,
      fontSize: style.fontSize,
      letterSpacing: style.letterSpacing,
      lineHeight: style.lineHeight,
      textDecoration: style.textDecoration,
      textAlignHorizontal: style.textAlignHorizontal,
      textAlignVertical: style.textAlignVertical,
      textAutoResize: style.textAutoResize,
      paragraphIndent: style.paragraphIndent,
      paragraphSpacing: style.paragraphSpacing,
      textCase: style.textCase
    }
  }));

  console.log("=== TEXT STYLES ===");
  console.log(`Found ${textStylesData.length} text styles:`);
  textStylesData.forEach((style, index) => {
    console.log(
      `${index + 1}. ${style.name} - ${style.style.fontFamily} ${
        style.style.fontStyle
      } ${style.style.fontSize}px (ID: ${style.id})`
    );
  });

  return textStylesData;
}

async function getLocalEffectStyles() {
  const effectStyles = figma.getLocalEffectStyles();
  const effectStylesData = effectStyles.map(style => ({
    id: style.id,
    name: style.name,
    effects: style.effects
  }));

  console.log("=== EFFECT STYLES ===");
  console.log(`Found ${effectStylesData.length} effect styles:`);
  effectStylesData.forEach((style, index) => {
    console.log(`${index + 1}. ${style.name} (ID: ${style.id})`);
  });

  return effectStylesData;
}

async function getLocalComponents() {
  try {
    console.log("=== SCANNING FOR DESIGN SYSTEM COMPONENTS ===");
    console.log(`Document: ${figma.root.name}`);

    // Get all main components and component sets from the entire document
    const allMainComponents = [];
    const componentMap = new Map(); // To avoid duplicates

    // Scan all pages for design system components with better filtering
    console.log("\nScanning all pages for design system components...");

    for (const page of figma.root.children) {
      if (page.type === "PAGE") {
        console.log(`\n📄 Scanning page: "${page.name}"`);

        // Get all component sets first (these are always important)
        const componentSets = page
          .findAllWithCriteria({
            types: ["COMPONENT_SET"]
          })
          .filter(comp => !comp.remote);

        // Get all standalone components (not part of component sets)
        const allComponents = page
          .findAllWithCriteria({
            types: ["COMPONENT"]
          })
          .filter(comp => !comp.remote);

        // Filter out components that are variants within component sets
        const standaloneComponents = allComponents.filter(comp => {
          // If component has a parent that is a component set, it's a variant
          if (comp.parent && comp.parent.type === "COMPONENT_SET") {
            return false;
          }
          // If component is named like a variant (contains "=" or specific patterns), check if it's in a set
          if (
            comp.name.includes("=") ||
            comp.name.includes("State=") ||
            comp.name.includes("Size=")
          ) {
            return false; // Likely a variant
          }
          return true; // Keep as standalone
        });

        const pageComponents = [...componentSets, ...standaloneComponents];

        console.log(
          `  Found ${componentSets.length} component sets and ${standaloneComponents.length} standalone components`
        );
        console.log(`  Total filtered components: ${pageComponents.length}`);

        if (pageComponents.length > 0) {
          console.log(`  Components on this page:`);
          pageComponents.forEach(component => {
            if (!componentMap.has(component.id)) {
              componentMap.set(component.id, component);
              allMainComponents.push(component);
              console.log(`    📦 ${component.type}: "${component.name}"`);
            }
          });
        } else {
          console.log(`  ⚠️ No main components found on this page`);

          // Enhanced debugging for pages that should have components
          const targetPages = [
            "Upload",
            "Table",
            "Breadcrumbs",
            "App Components",
            "Tabs"
          ];
          if (targetPages.includes(page.name)) {
            console.log(`  🔍 DETAILED DEBUG for "${page.name}" page:`);
            console.log(`    Page has ${page.children.length} direct children`);

            // Show all direct children
            page.children.slice(0, 5).forEach((child, idx) => {
              console.log(
                `    Child ${idx + 1}: "${child.name}" (${child.type})`
              );
            });

            // Check for deeply nested components
            const deepSearch = [];
            function searchDeep(node, depth = 0) {
              if (depth > 10) return; // Prevent infinite loops
              if (node.type === "COMPONENT" || node.type === "COMPONENT_SET") {
                deepSearch.push({ node, depth });
              }
              if ("children" in node && node.children) {
                for (const child of node.children) {
                  searchDeep(child, depth + 1);
                }
              }
            }

            for (const child of page.children) {
              searchDeep(child);
            }

            if (deepSearch.length > 0) {
              console.log(
                `    🎯 Found ${deepSearch.length} deeply nested components:`
              );
              deepSearch.forEach(({ node, depth }) => {
                console.log(
                  `      ${"  ".repeat(depth)}${node.type}: "${
                    node.name
                  }" (depth: ${depth})`
                );
              });

              // Add these deeply nested components to our collection
              console.log(`    ✅ Adding these nested components to library`);
              deepSearch.forEach(({ node }) => {
                if (!componentMap.has(node.id)) {
                  componentMap.set(node.id, node);
                  allMainComponents.push(node);
                  console.log(`      📦 Added ${node.type}: "${node.name}"`);
                }
              });
            } else {
              console.log(`    ❌ No components found even with deep search`);
            }
          } else {
            // Regular debug for other pages
            if (allComponents.length > 0) {
              console.log(`  🔍 Debug - All components found but filtered:`);
              allComponents.slice(0, 3).forEach(comp => {
                console.log(
                  `    - ${comp.type}: "${comp.name}" (Parent: ${comp.parent
                    ?.type || "none"})`
                );
              });
              if (allComponents.length > 3) {
                console.log(`    ... and ${allComponents.length - 3} more`);
              }
            }
          }
        }
      }
    }

    // Convert component data for library saving
    const componentsData = allMainComponents.map(component => {
      return {
        id: component.id,
        key: component.key,
        name: component.name,
        description: component.description,
        type: component.type,
        width: component.width,
        height: component.height,
        remote: component.remote,
        documentationLinks: component.documentationLinks || [],
        isInstance: false
      };
    });

    console.log("\n=== DESIGN SYSTEM LIBRARY SUMMARY ===");
    console.log(
      `Total design system components found: ${allMainComponents.length}`
    );

    // Component type breakdown
    const finalComponentsByType = {
      COMPONENT: componentsData.filter(c => c.type === "COMPONENT"),
      COMPONENT_SET: componentsData.filter(c => c.type === "COMPONENT_SET")
    };

    console.log("\n📊 Component type breakdown:");
    console.log(
      `  🔧 Component Sets: ${finalComponentsByType.COMPONENT_SET.length} (reusable component families)`
    );
    console.log(
      `  📦 Standalone Components: ${finalComponentsByType.COMPONENT.length} (individual components)`
    );

    if (finalComponentsByType.COMPONENT_SET.length > 0) {
      console.log("\n🔧 Component Sets being saved to library:");
      finalComponentsByType.COMPONENT_SET.forEach((component, index) => {
        console.log(`  ${index + 1}. "${component.name}" (${component.type})`);
      });
    }

    if (finalComponentsByType.COMPONENT.length > 0) {
      console.log("\n📦 Standalone Components being saved to library:");
      finalComponentsByType.COMPONENT.forEach((component, index) => {
        console.log(
          `  ${index + 1}. "${component.name}" (${component.type}) - ${
            component.width
          }x${component.height}px`
        );
      });
    }

    console.log(
      `\n✅ Ready to save ${componentsData.length} core design system components to library (excluding individual variants)`
    );
    return componentsData;
  } catch (error) {
    console.error("Error in getLocalComponents:", error);
    return [];
  }
}

async function getLocalVariables() {
  const collections = figma.variables.getLocalVariableCollections();
  const variablesData = [];

  console.log("=== VARIABLES ===");
  console.log(`Found ${collections.length} variable collections:`);

  for (const collection of collections) {
    const variables = collection.variableIds
      .map(id => figma.variables.getVariableById(id))
      .filter(v => v !== null);

    console.log(
      `\n--- Collection: ${collection.name} (${variables.length} variables) ---`
    );

    for (const variable of variables) {
      const keys = Object.keys(variable.valuesByMode);
      const firstKey = keys[0];

      let typeLabel;
      if (variable.resolvedType === "FLOAT") {
        typeLabel = "number";
      } else if (variable.resolvedType === "BOOLEAN") {
        typeLabel = "boolean";
      } else if (variable.resolvedType === "STRING") {
        typeLabel = "string";
      } else if (variable.resolvedType === "COLOR") {
        typeLabel = "color";
      }

      const variableValue = variable.valuesByMode[firstKey];
      console.log(
        `• ${variable.name} (${typeLabel}): ${variableValue} (ID: ${variable.id})`
      );

      variablesData.push({
        id: variable.id,
        name: variable.name,
        description: variable.description,
        key: variable.key,
        resolvedType: variable.resolvedType,
        type: typeLabel,
        collectionId: variable.variableCollectionId,
        collectionName: collection.name,
        valuesByMode: variable.valuesByMode,
        value: variableValue,
        remote: variable.remote
      });
    }
  }

  console.log(`\nTotal variables: ${variablesData.length}`);
  return variablesData;
}

async function saveToLocalStorage(data, fileName) {
  console.log("set storage");
  figma.clientStorage.setAsync(fileName, data);
}

module.exports = {
  getLocalPaintStyles,
  saveToLocalStorage,
  getLocalTextStyles,
  getLocalEffectStyles,
  getLocalComponents,
  getLocalVariables
};
