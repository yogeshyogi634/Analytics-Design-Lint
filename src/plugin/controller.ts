import {
  checkRadius,
  newCheckStrokes,
  checkType,
  newCheckFills,
  newCheckEffects,
  determineFill,
  gradientToCSS
  // customCheckTextFills,
  // uncomment this as an example of a custom lint function ^
} from "./lintingFunctions";

import { fetchRemoteStyles, groupLibrary } from "./remoteStyleFunctions";
import { analyzeDesignSystemUsage } from "./analysisEngine";

const {
  getLocalPaintStyles,
  getLocalTextStyles,
  getLocalEffectStyles,
  getLocalComponents,
  getLocalVariables
} = require("./styles");

figma.showUI(__html__, { width: 360, height: 580 });

let borderRadiusArray = [0, 2, 4, 8, 16, 24, 32];
let originalNodeTree: readonly any[] = [];
let lintVectors = false;
let localStylesLibrary = {};

// Styles used in our page
let usedRemoteStyles = {
  name: "Remote Styles",
  fills: [],
  strokes: [],
  text: [],
  effects: []
};

// Variables object we'll use for storing all the variables
// found in our page.
let variablesInUse = {
  name: "Variables",
  variables: []
};

let colorVariables;
let numbervariables;
let variablesWithGroupedConsumers;

figma.skipInvisibleInstanceChildren = true;

// Function to generate a UUID
// This way we can store ignored errors per document rather than
// sharing ignored errors across all documents.
function generateUUID() {
  return "xxxxxxxx-xxxx-4xxx-yxxx-xxxxxxxxxxxx".replace(/[xy]/g, function(c) {
    var r = (Math.random() * 16) | 0,
      v = c === "x" ? r : (r & 0x3) | 0x8;
    return v.toString(16);
  });
}

function getDocumentUUID() {
  // Try to get the UUID from the document's plugin data
  let uuid = figma.root.getPluginData("documentUUID");

  // If the UUID does not exist (empty string), generate a new one and store it
  if (!uuid) {
    uuid = generateUUID();
    figma.root.setPluginData("documentUUID", uuid);
  }

  return uuid;
}

// Set the unique ID we use for client storage.
const documentUUID = getDocumentUUID();

figma.on("documentchange", _event => {
  // When a change happens in the document
  // send a message to the plugin to look for changes.'
  figma.ui.postMessage({
    type: "change"
  });
});

figma.ui.onmessage = msg => {
  try {
    if (msg.type === "close") {
      figma.closePlugin();
    }

    // Load comprehensive library data when requested
    if (msg.type === "load-library-data") {
      (async function() {
        try {
          console.log("=== REFRESHING LIBRARY DATA ===");
          const paintStylesData = await getLocalPaintStyles();
          const textStylesData = await getLocalTextStyles();
          const effectStylesData = await getLocalEffectStyles();
          const componentsData = await getLocalComponents();
          const variablesData = await getLocalVariables();

          const currentLibraryData = {
            name: figma.root.name,
            fills: paintStylesData,
            text: textStylesData,
            effects: effectStylesData,
            components: componentsData,
            variables: variablesData,
            styles:
              paintStylesData.length +
              textStylesData.length +
              effectStylesData.length,
            componentsCount: componentsData.length,
            variablesCount: variablesData.length
          };

          // Send current design system data to UI
          figma.ui.postMessage({
            type: "library-data-refreshed",
            library: currentLibraryData,
            message: `Refreshed: ${currentLibraryData.styles} styles, ${currentLibraryData.componentsCount} components, ${currentLibraryData.variablesCount} variables`
          });

          console.log(
            `✅ Refreshed library data: ${currentLibraryData.styles} styles, ${currentLibraryData.componentsCount} components, ${currentLibraryData.variablesCount} variables`
          );
        } catch (error) {
          console.error("❌ Error refreshing library data:", error);
          figma.ui.postMessage({
            type: "library-refresh-error",
            message: "Failed to refresh library data"
          });
        }
      })();
    }

    if (msg.type === "step-2") {
      let layer = figma.getNodeById(msg.id);
      let layerArray = [];

      // Using figma UI selection and scroll to viewport requires an array.
      layerArray.push(layer);

      // Moves the layer into focus and selects so the user can update it.
      // uncomment the line below if you want to notify something has been selected.
      // figma.notify(`Layer ${layer.name} selected`, { timeout: 750 });
      figma.currentPage.selection = layerArray;
      figma.viewport.scrollAndZoomIntoView(layerArray);

      let layerData = JSON.stringify(layer, [
        "id",
        "name",
        "description",
        "fills",
        "key",
        "type",
        "remote",
        "paints",
        "fontName",
        "fontSize",
        "font"
      ]);

      figma.ui.postMessage({
        type: "step-2-complete",
        message: layerData
      });
    }

    // Fetch a specific node by ID.
    if (msg.type === "fetch-layer-data") {
      let layer = figma.getNodeById(msg.id);
      let layerArray = [];

      // Using figma UI selection and scroll to viewport requires an array.
      layerArray.push(layer);

      // Moves the layer into focus and selects so the user can update it.
      // uncomment the line below if you want to notify something has been selected.
      // figma.notify(`Layer ${layer.name} selected`, { timeout: 750 });
      figma.currentPage.selection = layerArray;
      figma.viewport.scrollAndZoomIntoView(layerArray);

      let layerData = JSON.stringify(layer, [
        "id",
        "name",
        "description",
        "fills",
        "key",
        "type",
        "remote",
        "paints",
        "fontName",
        "fontSize",
        "font"
      ]);

      figma.ui.postMessage({
        type: "fetched layer",
        message: layerData
      });
    }

    // Called when an update in the Figma file happens
    // so we can check what changed.
    if (msg.type === "update-errors") {
      figma.ui.postMessage({
        type: "updated errors",
        errors: lint(originalNodeTree, msg.libraries)
      });
    }

    // Used only to update the styles page when its selected.
    async function handleUpdateStylesPage() {
      const resetRemoteStyles = {
        name: "Remote Styles",
        fills: [],
        strokes: [],
        text: [],
        effects: []
      };

      await fetchRemoteStyles(resetRemoteStyles);

      const libraryWithGroupedConsumers = groupLibrary(resetRemoteStyles);

      libraryWithGroupedConsumers.fills.sort((a, b) =>
        a.name.localeCompare(b.name)
      );
      libraryWithGroupedConsumers.text.sort((a, b) =>
        a.name.localeCompare(b.name)
      );
      libraryWithGroupedConsumers.strokes.sort((a, b) =>
        a.name.localeCompare(b.name)
      );
      libraryWithGroupedConsumers.effects.sort((a, b) =>
        a.name.localeCompare(b.name)
      );

      figma.ui.postMessage({
        type: "remote-styles-imported",
        message: libraryWithGroupedConsumers
      });
    }

    // Updates all the styles listed on the styles page.
    if (msg.type === "update-styles-page") {
      handleUpdateStylesPage();
    }

    // Notify the user of an issue.
    if (msg.type === "notify-user") {
      figma.notify(msg.message, { timeout: 1000 });
    }

    // Updates client storage with a new ignored error
    // when the user selects "ignore" from the context menu
    if (msg.type === "update-storage") {
      let arrayToBeStored = JSON.stringify(msg.storageArray);
      figma.clientStorage.setAsync(documentUUID, arrayToBeStored);
    }

    // Clears all ignored errors
    // invoked from the settings menu
    if (msg.type === "update-storage-from-settings") {
      let arrayToBeStored = JSON.stringify(msg.storageArray);
      figma.clientStorage.setAsync(documentUUID, arrayToBeStored);

      figma.ui.postMessage({
        type: "reset storage",
        storage: arrayToBeStored
      });

      figma.notify("Cleared ignored errors", { timeout: 1000 });
    }

    // Remembers the last tab selected in the UI and sets it
    // to be active (layers vs error by category view)
    if (msg.type === "update-active-page-in-settings") {
      let pageToBeStored = JSON.stringify(msg.page);
      figma.clientStorage.setAsync("storedActivePage", pageToBeStored);
    }

    // Changes the linting rules, invoked from the settings menu
    if (msg.type === "update-lint-rules-from-settings") {
      lintVectors = msg.boolean;
    }

    // For when the user updates the border radius values to lint from the settings menu.
    if (msg.type === "update-border-radius") {
      let newRadiusArray = null;
      if (typeof msg.radiusValues === "string") {
        let newString = msg.radiusValues.replace(/\s+/g, "");
        const splitArray = newString.split(",");
        newRadiusArray = [];
        for (let i = 0; i < splitArray.length; i++) {
          const x = splitArray[i];
          if (x.trim().length && !isNaN(x)) {
            newRadiusArray.push(Number(x));
          }
        }

        // Most users won't add 0 to the array of border radius so let's add it in for them.
        if (newRadiusArray.indexOf(0) === -1) {
          newRadiusArray.unshift(0);
        }
      } else {
        newRadiusArray = msg.radiusValues;
      }

      // Update the array we pass into checkRadius for linting.
      newRadiusArray = newRadiusArray.sort((a, b) => a - b);
      borderRadiusArray = newRadiusArray;

      // Save this value in client storage.
      let radiusToBeStored = JSON.stringify(borderRadiusArray);
      figma.clientStorage.setAsync("storedRadiusValues", radiusToBeStored);

      figma.ui.postMessage({
        type: "fetched border radius",
        storage: JSON.stringify(borderRadiusArray)
      });

      figma.notify("Saved border radius, this can be changed in settings", {
        timeout: 1500
      });
    }

    if (msg.type === "reset-border-radius") {
      borderRadiusArray = [0, 2, 4, 8, 16, 24, 32];
      figma.clientStorage.setAsync("storedRadiusValues", []);

      figma.ui.postMessage({
        type: "fetched border radius",
        storage: JSON.stringify(borderRadiusArray)
      });

      figma.notify("Reset border radius value", { timeout: 1000 });
    }

    // Called from BulkErrorList when updating matching styles
    // or applying suggestion styles.

    if (msg.type === "select-multiple-layers") {
      const layerArray = msg.nodeArray;
      let nodesToBeSelected = [];

      for (let i = 0; i < layerArray.length; i++) {
        const item = layerArray[i];
        let layer = figma.getNodeById(item);
        // Using selection and viewport requires an array.
        nodesToBeSelected.push(layer);
      }

      // Moves the layer into focus and selects so the user can update it.
      figma.currentPage.selection = nodesToBeSelected;
      figma.viewport.scrollAndZoomIntoView(nodesToBeSelected);
      figma.notify(`${nodesToBeSelected.length} layers selected`, {
        timeout: 750
      });
    }

    function createPaintStyleFromNode(node, nodeArray, title) {
      // Check if the node has at least one fill
      if (node.fills && node.fills.length > 0) {
        // Get the first fill of the node with safe access
        const fill = node.fills && node.fills.length > 0 ? node.fills[0] : null;
        let currentFill = determineFill(node.fills);

        // Create a new paint style based on the fill properties of the node
        const newPaintStyle = figma.createPaintStyle();

        // Set the name and paint of the new paint style
        if (title !== "") {
          newPaintStyle.name = title;
        } else {
          newPaintStyle.name = `New Fill - ${currentFill}`;
        }

        newPaintStyle.paints = [fill];

        // Apply the new style to all of the layers the error exists on
        for (const node of nodeArray) {
          const layer = figma.getNodeById(node);

          layer.fillStyleId = newPaintStyle.id;
        }

        // Notify the user that the paint style has been created and applied
        figma.notify(
          `Fill style created and applied to ${nodeArray.length} layers`
        );
      }
    }

    function roundToDecimalPlaces(value, decimalPlaces) {
      const multiplier = Math.pow(10, decimalPlaces);
      return Math.round(value * multiplier) / multiplier;
    }

    function createStrokeStyleFromNode(node, nodeArray, title) {
      if (node.strokes && node.strokes.length > 0) {
        const stroke =
          node.strokes && node.strokes.length > 0 ? node.strokes[0] : null;

        const newStrokeStyle = figma.createPaintStyle();

        newStrokeStyle.name = "New Stroke Style";

        if (title !== "") {
          newStrokeStyle.name = title;
        } else {
          newStrokeStyle.name = "New Stroke Style";
        }

        newStrokeStyle.paints = [stroke];

        // Apply the new style to all of the layers the error exists on
        for (const node of nodeArray) {
          const layer = figma.getNodeById(node);

          layer.strokeStyleId = newStrokeStyle.id;
        }

        figma.notify(
          `Stroke style created and applied to ${nodeArray.length} layers`
        );
      }
    }

    function createEffectStyleFromNode(node, nodeArray, title) {
      // Check if the node has at least one effect
      if (node.effects && node.effects.length > 0) {
        // Get the effects of the node
        const effects = node.effects;

        let effectType =
          node.effects && node.effects.length > 0
            ? node.effects[0].type
            : "NONE";
        if (effectType === "DROP_SHADOW") {
          effectType = "Drop Shadow";
        } else if (effectType === "INNER_SHADOW") {
          effectType = "Inner Shadow";
        } else if (effectType === "LAYER_BLUR") {
          effectType = "Layer Blur";
        } else {
          effectType = "Background Blur";
        }

        const effectRadius =
          node.effects && node.effects.length > 0 ? node.effects[0].radius : 0;
        const roundedRadius = roundToDecimalPlaces(effectRadius, 1);

        // Create a new effect style based on the effect properties of the node
        const newEffectStyle = figma.createEffectStyle();

        if (title !== "") {
          newEffectStyle.name = title;
        } else {
          newEffectStyle.name = `${effectType} - Radius: ${roundedRadius}`;
        }

        newEffectStyle.effects = effects;

        // Apply the new style to all of the layers the error exists on
        for (const node of nodeArray) {
          const layer = figma.getNodeById(node);

          layer.effectStyleId = newEffectStyle.id;
        }

        // Notify the user that the effect style has been created and applied
        figma.notify(
          `Effect style created and applied to ${nodeArray.length} layers`
        );
      }
    }

    // Utility for creating new text styles from the select menu
    async function createTextStyleFromNode(node, nodeArray, title) {
      if (node.type === "TEXT") {
        // // Load the font used in the text node
        // await figma.loadFontAsync(node.fontName);

        try {
          await figma.loadFontAsync(node.fontName);
        } catch (error) {
          figma.notify(
            `Couldn't create a style because the following font isn't available: ${node.fontName.family}`
          );
          return;
        }

        // Get the properties of the text node
        const textStyle = {
          fontFamily: node.fontName.family,
          fontStyle: node.fontName.style,
          fontSize: node.fontSize,
          letterSpacing: node.letterSpacing,
          lineHeight: node.lineHeight,
          paragraphIndent: node.paragraphIndent,
          paragraphSpacing: node.paragraphSpacing,
          textCase: node.textCase,
          textDecoration: node.textDecoration
        };

        // Create a new text style based on the properties of the text node
        const newTextStyle = figma.createTextStyle();

        if (title !== "") {
          newTextStyle.name = title;
        } else {
          newTextStyle.name = `${textStyle.fontFamily} ${textStyle.fontStyle}`;
        }

        newTextStyle.fontName = {
          family: textStyle.fontFamily,
          style: textStyle.fontStyle
        };
        newTextStyle.fontSize = textStyle.fontSize;
        newTextStyle.letterSpacing = textStyle.letterSpacing;
        newTextStyle.lineHeight = textStyle.lineHeight;
        newTextStyle.paragraphIndent = textStyle.paragraphIndent;
        newTextStyle.paragraphSpacing = textStyle.paragraphSpacing;
        newTextStyle.textCase = textStyle.textCase;
        newTextStyle.textDecoration = textStyle.textDecoration;

        // Apply the new style to all of the layers the error exists on
        for (const textNode of nodeArray) {
          const layer = figma.getNodeById(textNode);

          if (layer.type === "TEXT") {
            layer.textStyleId = newTextStyle.id;
          }
        }

        figma.notify(
          `Text style created and applied to ${nodeArray.length} layers`
        );
      }
    }

    if (msg.type === "create-style") {
      // Grab a node to use so we have properties to create a style
      const node =
        msg.error.nodes && msg.error.nodes.length > 0
          ? figma.getNodeById(msg.error.nodes[0])
          : null;

      if (node) {
        if (msg.error.type === "text") {
          createTextStyleFromNode(node, msg.error.nodes, msg.title);
        } else if (msg.error.type === "fill") {
          createPaintStyleFromNode(node, msg.error.nodes, msg.title);
        } else if (msg.error.type === "effects") {
          createEffectStyleFromNode(node, msg.error.nodes, msg.title);
        } else if (msg.error.type === "stroke") {
          createStrokeStyleFromNode(node, msg.error.nodes, msg.title);
        }
      } else {
        console.error("Invalid node for style creation");
        figma.notify("Error: Invalid selection for style creation");
      }
    }

    // Serialize nodes to pass back to the UI.
    function serializeNodes(nodes) {
      let serializedNodes = JSON.stringify(nodes, [
        "name",
        "type",
        "children",
        "id"
      ]);

      return serializedNodes;
    }

    function lint(nodes, libraries, lockedParentNode = false) {
      let errorArray = [];

      // Use a for loop instead of forEach
      for (const node of nodes) {
        // Determine if the layer or its parent is locked.
        const isLayerLocked = lockedParentNode || node.locked;
        const nodeChildren = node.children;

        // Create a new object.
        const newObject = {
          id: node.id,
          errors: isLayerLocked ? [] : determineType(node, libraries),
          children: []
        };

        // Check if the node has children.
        if (nodeChildren) {
          // Recursively run this function to flatten out children and grandchildren nodes.
          newObject.children = node.children.map(childNode => childNode.id);
          const childErrors = lint(node.children, libraries, isLayerLocked);
          for (let i = 0; i < childErrors.length; i++) {
            errorArray.push(childErrors[i]);
          }
        }

        errorArray.push(newObject);
      }

      return errorArray;
    }

    function delay(time) {
      return new Promise(resolve => setTimeout(resolve, time));
    }

    // Counter to keep track of the total number of processed nodes
    let nodeCounter = 0;

    async function* lintAsync(nodes, libraries, lockedParentNode = false) {
      let errorArray = [];

      for (const node of nodes) {
        // Determine if the layer or its parent is locked.
        const isLayerLocked = lockedParentNode || node.locked;

        // Create a new object.
        const newObject = {
          id: node.id,
          errors: isLayerLocked ? [] : determineType(node, libraries),
          children: []
        };

        // Check if the node has children.
        if (node.children) {
          // Recursively run this function to flatten out children and grandchildren nodes.
          newObject.children = node.children.map(childNode => childNode.id);
          for await (const result of lintAsync(
            node.children,
            libraries,
            isLayerLocked
          )) {
            for (let i = 0; i < result.length; i++) {
              errorArray.push(result[i]);
            }
          }
        }

        errorArray.push(newObject);

        // Increment the node counter, this is our number of layers total.
        nodeCounter++;
        // console.log(nodeCounter);

        // Yield the result after processing a certain number of nodes
        if (nodeCounter % 1000 === 0) {
          yield errorArray;
          errorArray = [];
          await delay(5);
        }
      }

      // Yield any remaining results
      if (errorArray.length > 0) {
        yield errorArray;
      }
    }

    if (msg.type === "step-3") {
      // Use an async function to handle the asynchronous generator
      async function processLint() {
        const finalResult = [];

        for await (const result of lintAsync(originalNodeTree, msg.libraries)) {
          for (let i = 0; i < result.length; i++) {
            finalResult.push(result[i]);
          }
        }

        // Pass the final result back to the UI to be displayed.
        figma.ui.postMessage({
          type: "step-3-complete",
          errors: finalResult,
          message: serializeNodes(originalNodeTree)
        });
      }

      // Start the lint process
      figma.notify(`Design Lint is running and automatically detect changes`, {
        timeout: 1500
      });

      processLint();
    }

    // Import local styles to use as recommendations
    // This function doesn't save the styles, that's "save-library"
    if (msg.type === "find-local-styles") {
      (async function() {
        const paintStylesData = await getLocalPaintStyles();
        const textStylesData = await getLocalTextStyles();
        const effectStylesData = await getLocalEffectStyles();
        const componentsData = await getLocalComponents();
        const variablesData = await getLocalVariables();
        const fileName = figma.root.name;
        const totalStyles =
          effectStylesData.length +
          textStylesData.length +
          paintStylesData.length;
        const totalComponents = componentsData.length;
        const totalVariables = variablesData.length;

        const localStyles = {
          name: fileName,
          effects: effectStylesData,
          fills: paintStylesData,
          text: textStylesData,
          components: componentsData,
          variables: variablesData,
          styles: totalStyles,
          componentsCount: totalComponents,
          variablesCount: totalVariables
        };

        // Send the updated libraries array to the UI layer
        figma.ui.postMessage({
          type: "local-styles-imported",
          message: localStyles
        });
      })();
    }

    // Saves local styles as a library to use in every file.
    if (msg.type === "save-library") {
      (async function() {
        const paintStylesData = await getLocalPaintStyles();
        const textStylesData = await getLocalTextStyles();
        const effectStylesData = await getLocalEffectStyles();
        const componentsData = await getLocalComponents();
        const variablesData = await getLocalVariables();
        const fileName = figma.root.name;
        const totalStyles =
          effectStylesData.length +
          textStylesData.length +
          paintStylesData.length;
        const totalComponents = componentsData.length;
        const totalVariables = variablesData.length;
        const key = "libraryKey";

        const library = {
          name: fileName,
          effects: effectStylesData,
          fills: paintStylesData,
          text: textStylesData,
          components: componentsData,
          variables: variablesData,
          styles: totalStyles,
          componentsCount: totalComponents,
          variablesCount: totalVariables
        };

        // Fetch the stored libraries from client storage
        const storedLibraries = (await figma.clientStorage.getAsync(key)) || [];

        // Check if a library with the same name already exists in the libraries array
        const existingLibraryIndex = storedLibraries.findIndex(
          storedLibrary => storedLibrary.name === library.name
        );

        if (existingLibraryIndex !== -1) {
          // If the library exists, update the existing library
          storedLibraries[existingLibraryIndex] = library;
        } else {
          // If the library doesn't exist, add it to the libraries array
          storedLibraries.push(library);
        }

        // Save the updated libraries array to client storage
        await figma.clientStorage.setAsync(key, storedLibraries);

        // Send the updated libraries array to the UI layer
        figma.ui.postMessage({
          type: "library-imported",
          message: storedLibraries
        });
      })();
    }

    if (msg.type === "remove-library") {
      figma.clientStorage.setAsync("libraryKey", msg.storageArray);
    }

    // Get available libraries for selection
    if (msg.type === "get-available-libraries") {
      (async function() {
        try {
          const savedLibraries =
            (await figma.clientStorage.getAsync("libraryKey")) || [];
          figma.ui.postMessage({
            type: "libraries-loaded",
            availableLibraries: savedLibraries
          });
        } catch (error) {
          console.error("Error getting available libraries:", error);
          figma.ui.postMessage({
            type: "libraries-loaded",
            availableLibraries: []
          });
        }
      })();
    }

    // Check library status and provide guidance
    if (msg.type === "check-library-status") {
      (async function() {
        try {
          console.log("Checking design system library status...");

          // Get saved libraries to compare against
          const savedLibraries =
            (await figma.clientStorage.getAsync("libraryKey")) || [];
          const currentCollections = await figma.variables.getLocalVariableCollectionsAsync();

          let libraryStatus = {
            savedLibraries: savedLibraries.length,
            currentCollections: currentCollections.length,
            missingVariables: [],
            availableVariables: [],
            needsLibraryEnable: false,
            instructions: []
          };

          if (savedLibraries.length > 0 && currentCollections.length === 0) {
            libraryStatus.needsLibraryEnable = true;
            libraryStatus.instructions = [
              "1. Go to Assets panel in Figma (shift + I)",
              "2. Click on the book icon (Libraries)",
              "3. Find and enable your design system library (e.g., 'Elara Design System')",
              "4. Click 'Enable' next to the library name",
              "5. Refresh this plugin to see available variables"
            ];
          } else if (savedLibraries.length > 0) {
            // Check which variables from saved library are available
            const savedVars = savedLibraries[0].variables || [];
            const currentVars = [];

            for (const collection of currentCollections) {
              for (const varId of collection.variableIds) {
                const variable = figma.variables.getVariableById(varId);
                if (variable) currentVars.push(variable);
              }
            }

            libraryStatus.availableVariables = currentVars.length;
            const missingVariables = [];
            for (let i = 0; i < savedVars.length; i++) {
              const savedVar = savedVars[i];
              const foundVar = currentVars.some(
                currentVar =>
                  currentVar.name === savedVar.name ||
                  currentVar.key === savedVar.key
              );
              if (!foundVar) {
                missingVariables.push(savedVar);
              }
            }
            libraryStatus.missingVariables = missingVariables;

            if (libraryStatus.missingVariables.length > 0) {
              libraryStatus.needsLibraryEnable = true;
              libraryStatus.instructions = [
                `Found ${currentVars.length} variables, but ${libraryStatus.missingVariables.length} from your design system are missing.`,
                "1. Open Assets panel (shift + I)",
                "2. Click Libraries tab",
                "3. Make sure your design system library is enabled",
                "4. If not visible, ask your team for library access"
              ];
            }
          }

          figma.ui.postMessage({
            type: "library-status-checked",
            status: libraryStatus
          });
        } catch (error) {
          console.error("Error checking library status:", error);
          figma.ui.postMessage({
            type: "library-status-checked",
            status: { error: "Failed to check library status" }
          });
        }
      })();
    }

    // Get current live variables from Figma
    if (msg.type === "get-current-variables") {
      (async function() {
        try {
          console.log("Getting current live variables from Figma...");

          // Get all variable collections in the current file
          const collections = await figma.variables.getLocalVariableCollectionsAsync();
          const allVariables = [];

          for (const collection of collections) {
            console.log(
              `Processing collection: ${collection.name} with ${collection.variableIds.length} variables`
            );

            for (const varId of collection.variableIds) {
              const variable = figma.variables.getVariableById(varId);
              if (variable) {
                // Convert to the format expected by the UI
                const variableForUI = {
                  id: variable.id,
                  name: variable.name,
                  description: variable.description || "",
                  key: variable.key,
                  resolvedType: variable.resolvedType,
                  type: variable.resolvedType,
                  collectionId: collection.id,
                  collectionName: collection.name,
                  value: variable.valuesByMode[collection.defaultModeId],
                  valuesByMode: variable.valuesByMode,
                  remote: variable.remote || false // Add remote status
                };
                allVariables.push(variableForUI);
              }
            }
          }

          console.log(
            `Found ${allVariables.length} live variables in current file`
          );

          figma.ui.postMessage({
            type: "current-variables-loaded",
            variables: allVariables
          });
        } catch (error) {
          console.error("Error getting current variables:", error);
          figma.ui.postMessage({
            type: "current-variables-loaded",
            variables: []
          });
        }
      })();
    }

    // Get current element information for variable picker
    if (msg.type === "get-current-element-info") {
      (async function() {
        try {
          const selection = figma.currentPage.selection;

          if (selection.length === 0) {
            figma.ui.postMessage({
              type: "current-element-info",
              elementInfo: null
            });
            return;
          }

          const node = selection && selection.length > 0 ? selection[0] : null; // Get first selected element safely

          if (!node) {
            figma.ui.postMessage({
              type: "current-element-info",
              elementInfo: null
            });
            return;
          }

          const elementInfo: any = {
            name: node.name,
            type: node.type,
            hasNonDesignSystemValues: false,
            hasDesignSystemFill: false,
            hasDesignSystemRadius: false
          };

          // Check fill colors
          if (
            "fills" in node &&
            node.fills !== figma.mixed &&
            Array.isArray(node.fills) &&
            node.fills.length > 0
          ) {
            const firstFill = node.fills[0];
            if (firstFill && firstFill.type === "SOLID") {
              const { r, g, b } = firstFill.color;
              elementInfo.fillColor = `rgb(${Math.round(r * 255)}, ${Math.round(
                g * 255
              )}, ${Math.round(b * 255)})`;

              // Check if this fill is bound to a variable
              elementInfo.hasDesignSystemFill = !!(firstFill as any)
                .boundVariables?.color;

              if (!elementInfo.hasDesignSystemFill) {
                elementInfo.hasNonDesignSystemValues = true;
              }
            }
          }

          // Check corner radius
          if ("cornerRadius" in node && typeof node.cornerRadius === "number") {
            elementInfo.cornerRadius = node.cornerRadius;

            // Check if corner radius is bound to a variable
            try {
              const boundVariable = node.getBoundVariable("cornerRadius");
              elementInfo.hasDesignSystemRadius = !!boundVariable;
            } catch (e) {
              elementInfo.hasDesignSystemRadius = false;
            }

            if (
              !elementInfo.hasDesignSystemRadius &&
              elementInfo.cornerRadius > 0
            ) {
              elementInfo.hasNonDesignSystemValues = true;
            }
          }

          // Check text style (for text nodes)
          if (node.type === "TEXT") {
            elementInfo.hasDesignSystemTextStyle = !!node.textStyleId;

            if (!elementInfo.hasDesignSystemTextStyle) {
              elementInfo.hasNonDesignSystemValues = true;
            }
          }

          figma.ui.postMessage({
            type: "current-element-info",
            elementInfo: elementInfo
          });
        } catch (error) {
          console.error("Error getting current element info:", error);
          figma.ui.postMessage({
            type: "current-element-info",
            elementInfo: null
          });
        }
      })();
    }

    // Scan for design system violations
    if (msg.type === "scan-design-system-violations") {
      (async function() {
        try {
          const selection = figma.currentPage.selection;

          if (selection.length === 0) {
            figma.notify(
              "Please select elements to scan for design system violations"
            );
            return;
          }

          const violations = [];
          let violationId = 1;

          // Get saved libraries for comparison
          const savedLibraries =
            (await figma.clientStorage.getAsync("libraryKey")) || [];
          const designSystemVariables =
            savedLibraries.length > 0 ? savedLibraries[0].variables || [] : [];

          // Function to find similar color variable
          const findSimilarColorVariable = (
            r: number,
            g: number,
            b: number
          ) => {
            return designSystemVariables.find(variable => {
              if (variable.resolvedType !== "COLOR") return false;
              const value = variable.value;
              if (typeof value === "object" && value.r !== undefined) {
                const distance = Math.sqrt(
                  Math.pow(value.r - r, 2) +
                    Math.pow(value.g - g, 2) +
                    Math.pow(value.b - b, 2)
                );
                return distance < 0.1; // Color similarity threshold
              }
              return false;
            });
          };

          // Function to find similar number variable
          const findSimilarNumberVariable = (
            targetValue: number,
            variableNamePattern: string
          ) => {
            return designSystemVariables.find(variable => {
              if (variable.resolvedType !== "FLOAT") return false;
              if (!variable.name.toLowerCase().includes(variableNamePattern))
                return false;
              const value = parseFloat(variable.value);
              return Math.abs(value - targetValue) <= 4; // 4px tolerance
            });
          };

          // Function to find exact number match for spacing/sizing
          const findExactNumberMatch = (targetValue: number) => {
            return designSystemVariables.find(variable => {
              if (variable.resolvedType !== "FLOAT") return false;
              const value = parseFloat(variable.value);
              return value === targetValue;
            });
          };

          // Function to find closest number match
          const findClosestNumberMatch = (targetValue: number) => {
            let closest = null;
            let smallestDiff = Infinity;

            for (let i = 0; i < designSystemVariables.length; i++) {
              const variable = designSystemVariables[i];
              if (variable.resolvedType !== "FLOAT") continue;
              const value = parseFloat(variable.value);
              const diff = Math.abs(value - targetValue);
              if (diff < smallestDiff) {
                smallestDiff = diff;
                closest = variable;
              }
            }

            return smallestDiff <= 10 ? closest : null; // 10px max tolerance
          };

          // Scan each selected element
          for (const node of selection) {
            // Check fills
            if (
              "fills" in node &&
              node.fills !== figma.mixed &&
              Array.isArray(node.fills) &&
              node.fills.length > 0
            ) {
              const firstFill = node.fills[0];
              if (firstFill && firstFill.type === "SOLID") {
                const hasVariableFill = !!(firstFill as any).boundVariables
                  ?.color;

                if (!hasVariableFill) {
                  const { r, g, b } = firstFill.color;
                  const colorValue = `rgb(${Math.round(r * 255)}, ${Math.round(
                    g * 255
                  )}, ${Math.round(b * 255)})`;
                  const recommendedVariable = findSimilarColorVariable(r, g, b);

                  violations.push({
                    id: violationId++,
                    nodeId: node.id,
                    type: "fill",
                    elementName: node.name,
                    currentValue: colorValue,
                    recommendedVariable: recommendedVariable
                  });
                }
              }
            }

            // Check corner radius
            if (
              "cornerRadius" in node &&
              typeof node.cornerRadius === "number" &&
              node.cornerRadius > 0
            ) {
              let hasVariableRadius = false;
              try {
                const boundVariable = node.getBoundVariable("cornerRadius");
                hasVariableRadius = !!boundVariable;
              } catch (e) {
                hasVariableRadius = false;
              }

              if (!hasVariableRadius) {
                const recommendedVariable =
                  findExactNumberMatch(node.cornerRadius) ||
                  findSimilarNumberVariable(node.cornerRadius, "radius") ||
                  findClosestNumberMatch(node.cornerRadius);

                violations.push({
                  id: violationId++,
                  nodeId: node.id,
                  type: "radius",
                  elementName: node.name,
                  currentValue: node.cornerRadius,
                  recommendedVariable: recommendedVariable
                });
              }
            }

            // Check width (for spacing/sizing)
            if ("width" in node && typeof node.width === "number") {
              let hasVariableWidth = false;
              try {
                const boundVariable = node.getBoundVariable("width");
                hasVariableWidth = !!boundVariable;
              } catch (e) {
                hasVariableWidth = false;
              }

              if (!hasVariableWidth) {
                const recommendedVariable =
                  findExactNumberMatch(node.width) ||
                  findClosestNumberMatch(node.width);

                if (recommendedVariable) {
                  violations.push({
                    id: violationId++,
                    nodeId: node.id,
                    type: "width",
                    elementName: node.name,
                    currentValue: node.width,
                    recommendedVariable: recommendedVariable
                  });
                }
              }
            }

            // Check height (for spacing/sizing)
            if ("height" in node && typeof node.height === "number") {
              let hasVariableHeight = false;
              try {
                const boundVariable = node.getBoundVariable("height");
                hasVariableHeight = !!boundVariable;
              } catch (e) {
                hasVariableHeight = false;
              }

              if (!hasVariableHeight) {
                const recommendedVariable =
                  findExactNumberMatch(node.height) ||
                  findClosestNumberMatch(node.height);

                if (recommendedVariable) {
                  violations.push({
                    id: violationId++,
                    nodeId: node.id,
                    type: "height",
                    elementName: node.name,
                    currentValue: node.height,
                    recommendedVariable: recommendedVariable
                  });
                }
              }
            }

            // Check padding (for auto layout)
            if (
              "paddingLeft" in node &&
              typeof node.paddingLeft === "number" &&
              node.paddingLeft > 0
            ) {
              let hasVariablePadding = false;
              try {
                const boundVariable = node.getBoundVariable("paddingLeft");
                hasVariablePadding = !!boundVariable;
              } catch (e) {
                hasVariablePadding = false;
              }

              if (!hasVariablePadding) {
                const recommendedVariable =
                  findExactNumberMatch(node.paddingLeft) ||
                  findClosestNumberMatch(node.paddingLeft);

                if (recommendedVariable) {
                  violations.push({
                    id: violationId++,
                    nodeId: node.id,
                    type: "padding",
                    elementName: node.name,
                    currentValue: node.paddingLeft,
                    recommendedVariable: recommendedVariable
                  });
                }
              }
            }

            // Check item spacing (for auto layout)
            if (
              "itemSpacing" in node &&
              typeof node.itemSpacing === "number" &&
              node.itemSpacing > 0
            ) {
              let hasVariableSpacing = false;
              try {
                const boundVariable = node.getBoundVariable("itemSpacing");
                hasVariableSpacing = !!boundVariable;
              } catch (e) {
                hasVariableSpacing = false;
              }

              if (!hasVariableSpacing) {
                const recommendedVariable =
                  findExactNumberMatch(node.itemSpacing) ||
                  findClosestNumberMatch(node.itemSpacing);

                if (recommendedVariable) {
                  violations.push({
                    id: violationId++,
                    nodeId: node.id,
                    type: "spacing",
                    elementName: node.name,
                    currentValue: node.itemSpacing,
                    recommendedVariable: recommendedVariable
                  });
                }
              }
            }

            // Check text styles (for text nodes)
            if (node.type === "TEXT") {
              if (!node.textStyleId) {
                violations.push({
                  id: violationId++,
                  nodeId: node.id,
                  type: "text-style",
                  elementName: node.name,
                  currentValue: `${(node as any).fontName?.family ||
                    "Unknown"} ${(node as any).fontSize || "Unknown"}px`,
                  recommendedVariable: null // Text styles would need different logic
                });
              }
            }

            // Check stroke colors
            if (
              "strokes" in node &&
              node.strokes !== figma.mixed &&
              Array.isArray(node.strokes) &&
              node.strokes.length > 0
            ) {
              const firstStroke = node.strokes[0];
              if (firstStroke && firstStroke.type === "SOLID") {
                const hasVariableStroke = !!(firstStroke as any).boundVariables
                  ?.color;

                if (!hasVariableStroke && node.strokes.length > 0) {
                  const { r, g, b } = firstStroke.color;
                  const colorValue = `rgb(${Math.round(r * 255)}, ${Math.round(
                    g * 255
                  )}, ${Math.round(b * 255)})`;
                  const recommendedVariable = findSimilarColorVariable(r, g, b);

                  violations.push({
                    id: violationId++,
                    nodeId: node.id,
                    type: "stroke",
                    elementName: node.name,
                    currentValue: colorValue,
                    recommendedVariable: recommendedVariable
                  });
                }
              }
            }
          }

          console.log(`Found ${violations.length} design system violations`);
          figma.ui.postMessage({
            type: "design-system-violations",
            violations: violations
          });
        } catch (error) {
          console.error("Error scanning for violations:", error);
          figma.ui.postMessage({
            type: "design-system-violations",
            violations: []
          });
        }
      })();
    }

    // Fix individual design system violation
    if (msg.type === "fix-design-system-violation") {
      (async function() {
        try {
          const node = figma.getNodeById(msg.nodeId);
          if (!node) {
            figma.notify("Element not found");
            return;
          }

          const variable = figma.variables.getVariableById(msg.variableId);
          if (!variable) {
            figma.notify("Variable not found");
            return;
          }

          // Apply the variable based on violation type
          if (msg.violationType === "fill" && "fills" in node) {
            const fills = JSON.parse(JSON.stringify(node.fills));
            if (
              Array.isArray(fills) &&
              fills.length > 0 &&
              fills[0] &&
              fills[0].type === "SOLID"
            ) {
              fills[0] = {
                type: "SOLID",
                color: { r: 1, g: 0, b: 1 }, // Placeholder color
                boundVariables: {
                  color: { type: "VARIABLE_ALIAS", id: msg.variableId }
                }
              };
              node.fills = fills;
            }
          } else if (msg.violationType === "radius" && "cornerRadius" in node) {
            node.setBoundVariable("cornerRadius", variable);
          } else if (msg.violationType === "width" && "width" in node) {
            node.setBoundVariable("width", variable);
          } else if (msg.violationType === "height" && "height" in node) {
            node.setBoundVariable("height", variable);
          } else if (msg.violationType === "padding" && "paddingLeft" in node) {
            node.setBoundVariable("paddingLeft", variable);
            node.setBoundVariable("paddingRight", variable);
            node.setBoundVariable("paddingTop", variable);
            node.setBoundVariable("paddingBottom", variable);
          } else if (msg.violationType === "spacing" && "itemSpacing" in node) {
            node.setBoundVariable("itemSpacing", variable);
          } else if (msg.violationType === "stroke" && "strokes" in node) {
            const strokes = JSON.parse(JSON.stringify(node.strokes));
            if (
              Array.isArray(strokes) &&
              strokes.length > 0 &&
              strokes[0] &&
              strokes[0].type === "SOLID"
            ) {
              strokes[0] = {
                type: "SOLID",
                color: { r: 1, g: 0, b: 1 }, // Placeholder color
                boundVariables: {
                  color: { type: "VARIABLE_ALIAS", id: msg.variableId }
                }
              };
              node.strokes = strokes;
            }
          }

          figma.notify(`Applied "${msg.variableName}" to ${node.name}`);
        } catch (error) {
          console.error("Error fixing violation:", error);
          figma.notify("Error applying fix");
        }
      })();
    }

    // Analyze design system usage against saved libraries
    if (msg.type === "analyze-design-system-usage") {
      (async function() {
        try {
          console.log("🚀 STARTING ANALYSIS - Initial validation");

          // Early validation to prevent crashes
          if (!figma || !figma.currentPage) {
            throw new Error("Figma API not available");
          }

          if (!figma.currentPage.selection) {
            throw new Error("Selection not available");
          }

          console.log("✅ Basic API validation passed");

          const fileName = figma.root.name;

          // Get actually USED elements in the current file, not local ones
          const usedStyles = {
            fills: [],
            strokes: [],
            text: [],
            effects: []
          };
          const usedComponents = [];
          const usedVariables = [];

          // Get saved libraries first to know what to look for
          const savedLibraries =
            (await figma.clientStorage.getAsync("libraryKey")) || [];

          if (savedLibraries.length === 0) {
            figma.ui.postMessage({
              type: "analysis-error",
              message:
                "No saved design system libraries found. Please save a design system library first."
            });
            return;
          }

          const getAllRelevantChildren = (
            node: SceneNode,
            currentDepth: number,
            maxDepth: number
          ): SceneNode[] => {
            const children: SceneNode[] = [];

            if (
              currentDepth >= maxDepth ||
              !("children" in node) ||
              !node.children
            ) {
              return children;
            }

            for (const child of node.children) {
              // Include all components for proper design system analysis
              // Don't exclude navigation elements since they are part of design systems

              // Only include visible nodes that are relevant to design analysis
              if (
                child.visible &&
                (child.type === "TEXT" ||
                  child.type === "FRAME" ||
                  child.type === "COMPONENT" ||
                  child.type === "INSTANCE" ||
                  child.type === "RECTANGLE" ||
                  child.type === "ELLIPSE" ||
                  child.type === "VECTOR" ||
                  child.type === "LINE" ||
                  child.type === "COMPONENT_SET")
              ) {
                children.push(child);
                // Recursively get children up to max depth
                const relevantChildren = getAllRelevantChildren(
                  child,
                  currentDepth + 1,
                  maxDepth
                );
                for (let i = 0; i < relevantChildren.length; i++) {
                  children.push(relevantChildren[i]);
                }
              }
            }

            return children;
          };

          // Use the specified library or default to first one
          const targetLibraryIndex = msg.libraryIndex || 0;
          const targetLibrary =
            savedLibraries[targetLibraryIndex] || savedLibraries[0];

          console.log("Target library for analysis:", targetLibrary.name);

          // Scan the selected nodes or current page for used styles, components, and variables
          let nodesToAnalyze = [];

          if (figma.currentPage.selection.length > 0) {
            // If something is selected, analyze only the selected elements
            console.log(
              `Analyzing ${figma.currentPage.selection.length} selected elements`
            );

            // Get all nodes within the selected elements
            for (let i = 0; i < figma.currentPage.selection.length; i++) {
              const selectedNode = figma.currentPage.selection[i];
              nodesToAnalyze.push(selectedNode);

              // Only get immediate and relevant children, not deeply nested ones
              if ("children" in selectedNode && selectedNode.children) {
                const relevantChildren = getAllRelevantChildren(
                  selectedNode,
                  0,
                  1
                ); // Max 1 level deep for more precise analysis
                for (let j = 0; j < relevantChildren.length; j++) {
                  nodesToAnalyze.push(relevantChildren[j]);
                }
              }
            }
            console.log(
              `Selection contains ${nodesToAnalyze.length} total nodes to analyze`
            );
          } else {
            // If nothing is selected, show error message
            figma.ui.postMessage({
              type: "analysis-error",
              message:
                "Please select a frame or section to analyze. The analysis works best when you select specific elements rather than analyzing the entire page."
            });
            return;
          }

          console.log(
            `Analyzing ${nodesToAnalyze.length} nodes in ${fileName}`
          );

          console.log(
            `Scanning ${nodesToAnalyze.length} nodes for all used styles, components, and variables`
          );

          // Collect ALL styles within the selection/page for analysis (including hardcoded values)
          for (const node of nodesToAnalyze) {
            try {
              // Collect ALL fills (both styled and hardcoded)
              if (
                "fills" in node &&
                node.fills !== figma.mixed &&
                Array.isArray(node.fills) &&
                node.fills.length > 0
              ) {
                // If element has a fillStyleId, collect the style
                if (node.fillStyleId && typeof node.fillStyleId !== "symbol") {
                  const style = figma.getStyleById(node.fillStyleId);
                  if (style && !usedStyles.fills.find(s => s.id === style.id)) {
                    usedStyles.fills.push({
                      id: style.id,
                      key: style.key,
                      name: style.name,
                      remote: style.remote,
                      nodeId: node.id,
                      nodeName: node.name,
                      styleId: node.fillStyleId,
                      paint:
                        node.fills && node.fills.length > 0
                          ? node.fills[0]
                          : null
                    });
                    if (usedStyles.fills.length <= 10) {
                      console.log(
                        `Found fill style: ${style.name} (${
                          style.remote ? "remote" : "local"
                        }) on node: ${node.name}`
                      );
                    }
                  }
                } else {
                  // Check for hardcoded fills (no style ID AND no bound variable)
                  try {
                    if (
                      node.fills &&
                      Array.isArray(node.fills) &&
                      node.fills.length > 0
                    ) {
                      const fill = node.fills[0];
                      if (
                        fill &&
                        typeof fill === "object" &&
                        fill.type === "SOLID"
                      ) {
                        // First check if this fill is bound to a theme variable
                        let hasBoundFillVariable = false;
                        try {
                          if (
                            node.boundVariables &&
                            node.boundVariables.fills
                          ) {
                            hasBoundFillVariable = true;
                            console.log(
                              `✅ ${node.name} uses theme variable for fill - design system compliant`
                            );
                          }
                        } catch (e) {
                          hasBoundFillVariable = false;
                        }

                        // Only mark as hardcoded if it has NO style ID AND NO bound variable
                        if (!hasBoundFillVariable) {
                          const fillId = `hardcoded-fill-${node.id}`;
                          if (!usedStyles.fills.find(s => s.id === fillId)) {
                            usedStyles.fills.push({
                              id: fillId,
                              key: null, // No key for hardcoded values
                              name: `Hardcoded Fill on ${node.name}`,
                              remote: false,
                              nodeId: node.id,
                              nodeName: node.name,
                              paint: fill,
                              isHardcoded: true
                            });
                            if (usedStyles.fills.length <= 10) {
                              console.log(
                                `Found truly hardcoded fill on node: ${node.name} (no theme variable)`
                              );
                            }
                          }
                        }
                      }
                    }
                  } catch (fillError) {
                    console.warn(
                      `Error processing hardcoded fill for node ${node.name}:`,
                      fillError
                    );
                  }
                }
              }

              // Collect ALL strokes (both styled and hardcoded)
              if (
                "strokes" in node &&
                node.strokes !== figma.mixed &&
                Array.isArray(node.strokes) &&
                node.strokes.length > 0
              ) {
                // If element has a strokeStyleId, collect the style
                if (
                  node.strokeStyleId &&
                  typeof node.strokeStyleId !== "symbol"
                ) {
                  const style = figma.getStyleById(node.strokeStyleId);
                  if (
                    style &&
                    !usedStyles.strokes.find(s => s.id === style.id)
                  ) {
                    usedStyles.strokes.push({
                      id: style.id,
                      key: style.key,
                      name: style.name,
                      remote: style.remote,
                      nodeId: node.id,
                      nodeName: node.name,
                      styleId: node.strokeStyleId,
                      paint:
                        node.strokes && node.strokes.length > 0
                          ? node.strokes[0]
                          : null
                    });
                    if (usedStyles.strokes.length <= 10) {
                      console.log(
                        `Found stroke style: ${style.name} (${
                          style.remote ? "remote" : "local"
                        }) on node: ${node.name}`
                      );
                    }
                  }
                } else {
                  // Check for hardcoded strokes (no style ID AND no bound variable)
                  try {
                    if (
                      node.strokes &&
                      Array.isArray(node.strokes) &&
                      node.strokes.length > 0
                    ) {
                      const stroke = node.strokes[0];
                      if (
                        stroke &&
                        typeof stroke === "object" &&
                        stroke.type === "SOLID"
                      ) {
                        // First check if this stroke is bound to a theme variable
                        let hasBoundStrokeVariable = false;
                        try {
                          if (
                            node.boundVariables &&
                            node.boundVariables.strokes
                          ) {
                            hasBoundStrokeVariable = true;
                            console.log(
                              `✅ ${node.name} uses theme variable for stroke - design system compliant`
                            );
                          }
                        } catch (e) {
                          hasBoundStrokeVariable = false;
                        }

                        // Only mark as hardcoded if it has NO style ID AND NO bound variable
                        if (!hasBoundStrokeVariable) {
                          const strokeId = `hardcoded-stroke-${node.id}`;
                          if (
                            !usedStyles.strokes.find(s => s.id === strokeId)
                          ) {
                            usedStyles.strokes.push({
                              id: strokeId,
                              key: null, // No key for hardcoded values
                              name: `Hardcoded Stroke on ${node.name}`,
                              remote: false,
                              nodeId: node.id,
                              nodeName: node.name,
                              paint: stroke,
                              isHardcoded: true
                            });
                            if (usedStyles.strokes.length <= 10) {
                              console.log(
                                `Found truly hardcoded stroke on node: ${node.name} (no theme variable)`
                              );
                            }
                          }
                        }
                      }
                    }
                  } catch (strokeError) {
                    console.warn(
                      `Error processing hardcoded stroke for node ${node.name}:`,
                      strokeError
                    );
                  }
                }
              }

              // Collect ALL text (both styled and hardcoded)
              if (node.type === "TEXT") {
                // If element has a textStyleId, collect the style
                if (node.textStyleId && typeof node.textStyleId !== "symbol") {
                  const style = figma.getStyleById(node.textStyleId);
                  if (style && !usedStyles.text.find(s => s.id === style.id)) {
                    usedStyles.text.push({
                      id: style.id,
                      key: style.key,
                      name: style.name,
                      remote: style.remote,
                      nodeId: node.id,
                      nodeName: node.name,
                      styleId: node.textStyleId,
                      style: {
                        fontFamily: node.fontName?.family || "Unknown",
                        fontStyle: node.fontName?.style || "Unknown",
                        fontSize: node.fontSize || "Unknown"
                      }
                    });
                    if (usedStyles.text.length <= 10) {
                      console.log(
                        `Found text style: ${style.name} (${
                          style.remote ? "remote" : "local"
                        }) on node: ${node.name}`
                      );
                    }
                  }
                } else {
                  // Collect hardcoded text (no style ID)
                  const textId = `hardcoded-text-${node.id}`;
                  if (!usedStyles.text.find(s => s.id === textId)) {
                    usedStyles.text.push({
                      id: textId,
                      key: null, // No key for hardcoded values
                      name: `Hardcoded Text on ${node.name}`,
                      remote: false,
                      nodeId: node.id,
                      nodeName: node.name,
                      style: {
                        fontFamily: node.fontName?.family || "Unknown",
                        fontStyle: node.fontName?.style || "Unknown",
                        fontSize: node.fontSize || "Unknown"
                      },
                      isHardcoded: true
                    });
                    if (usedStyles.text.length <= 10) {
                      console.log(`Found hardcoded text on node: ${node.name}`);
                    }
                  }
                }
              }

              // Collect ALL effect styles within selection
              if (
                node.effectStyleId &&
                typeof node.effectStyleId !== "symbol"
              ) {
                const style = figma.getStyleById(node.effectStyleId);
                if (style && !usedStyles.effects.find(s => s.id === style.id)) {
                  usedStyles.effects.push({
                    id: style.id,
                    key: style.key,
                    name: style.name,
                    remote: style.remote,
                    nodeId: node.id,
                    nodeName: node.name
                  });
                  if (usedStyles.effects.length <= 10) {
                    console.log(
                      `Found effect style: ${style.name} (${
                        style.remote ? "remote" : "local"
                      }) on node: ${node.name}`
                    );
                  }
                }
              }

              // Collect COMPONENTS, COMPONENT_SETS, and meaningful FRAMES that act as components
              const isComponentType =
                node.type === "COMPONENT" ||
                node.type === "COMPONENT_SET" ||
                (node.type === "FRAME" && !isLikelyTextHeading(node));

              // Include frames that are complex enough to be considered components

              // Helper function to detect if a frame is likely just a text heading container
              function isLikelyTextHeading(frame) {
                if (!frame.children || frame.children.length === 0) return true;

                // Single text element - likely heading
                if (
                  frame.children.length === 1 &&
                  frame.children[0].type === "TEXT"
                )
                  return true;

                // Check for typical heading/simple container patterns
                if (
                  frame.name.match(
                    /(heading|title|label|h1|h2|h3|h4|h5|h6|text)/i
                  )
                )
                  return true;

                // Very simple containers with minimal children
                if (frame.children.length <= 2) {
                  const textOnlyChildren = frame.children.filter(
                    child => child.type === "TEXT"
                  ).length;
                  if (textOnlyChildren === frame.children.length) return true;
                }

                // Complex components like "Signee Details" should NOT be considered text headings
                if (
                  frame.name.toLowerCase().includes("details") ||
                  frame.name.toLowerCase().includes("form") ||
                  frame.name.toLowerCase().includes("card") ||
                  frame.name.toLowerCase().includes("section") ||
                  frame.children.length >= 3
                ) {
                  return false;
                }

                return false;
              }

              // Additional check for complex UI containers that should be components
              const isComplexContainer =
                node.type === "FRAME" &&
                // Look for frames with diverse child types (indicating complex UI)
                node.children &&
                node.children.length >= 3 &&
                // Has multiple different node types (text, buttons, inputs, etc.)
                getUniqueChildTypes(node).length >= 2 &&
                // Has some visual structure (background, borders, etc.)
                ((node.fills &&
                  node.fills.length > 0 &&
                  node.fills !== figma.mixed) ||
                  (node.strokes && node.strokes.length > 0) ||
                  (node.effects && node.effects.length > 0)) &&
                // Not navigation or page-level containers
                !node.name.toLowerCase().includes("page") &&
                !node.name.toLowerCase().includes("screen") &&
                !isLikelyTextHeading(node);

              // Helper to get unique child types
              function getUniqueChildTypes(frame) {
                if (!frame.children) return [];
                const typeSet = new Set();
                for (let i = 0; i < frame.children.length; i++) {
                  typeSet.add(frame.children[i].type);
                }
                const uniqueTypes = [];
                for (const type of typeSet) {
                  uniqueTypes.push(type);
                }
                return uniqueTypes;
              }

              // INCLUSIVE COMPONENT COLLECTION: Collect all potential components including frames
              if (
                isComponentType &&
                !usedComponents.find(c => c.id === node.id)
              ) {
                const nodeName = node.name.toLowerCase();

                // Check if it's a design system component
                const isElaraDesignSystemComponent =
                  nodeName.includes("elara") || node.name.includes("ELARA");
                const isStateComponent =
                  /^(master\s+state|collapsed\s+state|state|default\s+state)/i.test(
                    nodeName
                  ) ||
                  /state=\w+/i.test(nodeName) ||
                  nodeName.includes("collapsed") ||
                  nodeName.includes("expanded");

                // Include ALL components and frames for analysis - let analysis engine determine compliance
                const shouldInclude = true; // Include everything for comprehensive analysis

                if (shouldInclude) {
                  usedComponents.push({
                    id: node.id,
                    key: node.key,
                    name: node.name,
                    type: node.type,
                    remote: node.remote,
                    nodeId: node.id,
                    nodeName: node.name,
                    // Add metadata to help analysis engine
                    isDesignSystemCandidate:
                      isElaraDesignSystemComponent || isStateComponent,
                    isCustomFrame:
                      node.type === "FRAME" &&
                      !isElaraDesignSystemComponent &&
                      !isStateComponent
                  });
                  if (usedComponents.length <= 20) {
                    const typeLabel = isElaraDesignSystemComponent
                      ? "[ELARA-DESIGN-SYSTEM]"
                      : isStateComponent
                      ? "[STATE-COMPONENT]"
                      : node.type === "FRAME"
                      ? "[CUSTOM-FRAME-NEEDS-ANALYSIS]"
                      : `[${node.type}]`;
                    console.log(
                      `✅ DETECTED COMPONENT: ${node.name} (${
                        node.remote ? "remote" : "local"
                      }) ${typeLabel}`
                    );

                    // Special logging for "Signee Details" type components
                    if (
                      nodeName.includes("signee") ||
                      nodeName.includes("details") ||
                      nodeName.includes("client")
                    ) {
                      console.log(
                        `🎯 FOUND TARGET COMPONENT: "${node.name}" - should be flagged as outside design system`
                      );
                    }
                  }
                }
              }

              // Collect ALL instances and their main components within selection (INCLUDING ELARA-DESIGN-SYSTEM navigation elements)
              if (node.type === "INSTANCE" && node.mainComponent) {
                const mainComp = node.mainComponent;
                const instanceName = node.name.toLowerCase();
                const mainCompName = mainComp.name.toLowerCase();

                // INCLUDE navigation instances from ELARA-DESIGN-SYSTEM and state components
                const isElaraInstance =
                  instanceName.includes("elara") ||
                  node.name.includes("ELARA") ||
                  mainCompName.includes("elara") ||
                  mainComp.name.includes("ELARA");

                const isStateInstance =
                  /^(master\s+state|collapsed\s+state|state|default\s+state)/i.test(
                    instanceName
                  ) ||
                  /state=\w+/i.test(instanceName) ||
                  /^(master\s+state|collapsed\s+state|state|default\s+state)/i.test(
                    mainCompName
                  ) ||
                  /state=\w+/i.test(mainCompName);

                const isNavigationInstance =
                  instanceName.includes("breadcrumb") ||
                  instanceName.includes("navigation") ||
                  instanceName.includes("nav") ||
                  instanceName.includes("header") ||
                  instanceName.includes("footer") ||
                  instanceName.includes("sidebar") ||
                  mainCompName.includes("breadcrumb") ||
                  mainCompName.includes("navigation") ||
                  mainCompName.includes("nav") ||
                  mainCompName.includes("header") ||
                  mainCompName.includes("footer") ||
                  mainCompName.includes("sidebar");

                // Include instance if it's from ELARA design system OR state component OR if it's not navigation
                const shouldIncludeInstance =
                  isElaraInstance || isStateInstance || !isNavigationInstance;

                // Add the instance itself with mainComponent key for precise matching
                if (
                  !usedComponents.find(c => c.id === node.id) &&
                  shouldIncludeInstance
                ) {
                  usedComponents.push({
                    id: node.id,
                    key: node.key,
                    name: node.name,
                    type: "INSTANCE",
                    remote: node.remote,
                    mainComponentKey: mainComp.key,
                    mainComponentName: mainComp.name,
                    nodeId: node.id,
                    nodeName: node.name
                  });
                  if (usedComponents.length <= 15) {
                    console.log(
                      `Found instance: ${node.name} → ${
                        mainComp.name
                      } (mainKey: ${mainComp.key}) ${
                        isElaraInstance
                          ? "[ELARA-DESIGN-SYSTEM]"
                          : isStateInstance
                          ? "[STATE-COMPONENT]"
                          : ""
                      }`
                    );
                  }
                }

                // Also add the main component for reference (if ELARA or not navigation)
                if (
                  !usedComponents.find(c => c.id === mainComp.id) &&
                  shouldIncludeInstance
                ) {
                  usedComponents.push({
                    id: mainComp.id,
                    key: mainComp.key,
                    name: mainComp.name,
                    type: "COMPONENT",
                    remote: mainComp.remote,
                    nodeId: node.id, // Use the instance nodeId for navigation
                    nodeName: node.name
                  });
                }
              }

              // Enhanced variable collection - scan ALL variable usages
              const scanNodeForVariables = (scanNode: SceneNode) => {
                try {
                  // 1. Check direct boundVariables
                  if ("boundVariables" in scanNode && scanNode.boundVariables) {
                    const boundVariables = scanNode.boundVariables;
                    for (const [property, variableRef] of Object.entries(
                      boundVariables
                    )) {
                      let variableId = null;

                      if (property === "fills" && Array.isArray(variableRef)) {
                        variableId = variableRef[0]?.id;
                      } else if (
                        property === "componentProperties" &&
                        variableRef &&
                        typeof variableRef === "object"
                      ) {
                        variableId = variableRef["Has Items"]?.id;
                      } else if (
                        variableRef &&
                        typeof variableRef === "object" &&
                        variableRef.id
                      ) {
                        variableId = variableRef.id;
                      }

                      if (
                        variableId &&
                        !usedVariables.find(v => v.id === variableId)
                      ) {
                        try {
                          const variable = figma.variables.getVariableById(
                            variableId
                          );
                          if (variable) {
                            usedVariables.push({
                              id: variable.id,
                              key: variable.key,
                              name: variable.name,
                              type: variable.resolvedType,
                              remote: variable.remote,
                              nodeId: scanNode.id,
                              nodeName: scanNode.name,
                              boundProperty: property,
                              value:
                                variable.valuesByMode[
                                  Object.keys(variable.valuesByMode)[0]
                                ]
                            });
                            console.log(
                              `📍 Found variable "${variable.name}" on ${scanNode.name} (${property})`
                            );
                          }
                        } catch (error) {
                          console.warn(
                            `Could not access variable ${variableId}`
                          );
                        }
                      }
                    }
                  }

                  // 2. Check fills array for bound variables
                  if ("fills" in scanNode && Array.isArray(scanNode.fills)) {
                    scanNode.fills.forEach((fill, index) => {
                      if (fill && fill.boundVariables) {
                        for (const [property, variableRef] of Object.entries(
                          fill.boundVariables
                        )) {
                          if (
                            variableRef &&
                            variableRef.id &&
                            !usedVariables.find(v => v.id === variableRef.id)
                          ) {
                            try {
                              const variable = figma.variables.getVariableById(
                                variableRef.id
                              );
                              if (variable) {
                                usedVariables.push({
                                  id: variable.id,
                                  key: variable.key,
                                  name: variable.name,
                                  type: variable.resolvedType,
                                  remote: variable.remote,
                                  nodeId: scanNode.id,
                                  nodeName: scanNode.name,
                                  boundProperty: `fills[${index}].${property}`,
                                  value:
                                    variable.valuesByMode[
                                      Object.keys(variable.valuesByMode)[0]
                                    ]
                                });
                                console.log(
                                  `🎨 Found fill variable "${variable.name}" on ${scanNode.name}`
                                );
                              }
                            } catch (error) {
                              console.warn(
                                `Could not access fill variable ${variableRef.id}`
                              );
                            }
                          }
                        }
                      }
                    });
                  }

                  // 3. Check strokes array for bound variables
                  if (
                    "strokes" in scanNode &&
                    Array.isArray(scanNode.strokes)
                  ) {
                    scanNode.strokes.forEach((stroke, index) => {
                      if (stroke && stroke.boundVariables) {
                        for (const [property, variableRef] of Object.entries(
                          stroke.boundVariables
                        )) {
                          if (
                            variableRef &&
                            variableRef.id &&
                            !usedVariables.find(v => v.id === variableRef.id)
                          ) {
                            try {
                              const variable = figma.variables.getVariableById(
                                variableRef.id
                              );
                              if (variable) {
                                usedVariables.push({
                                  id: variable.id,
                                  key: variable.key,
                                  name: variable.name,
                                  type: variable.resolvedType,
                                  remote: variable.remote,
                                  nodeId: scanNode.id,
                                  nodeName: scanNode.name,
                                  boundProperty: `strokes[${index}].${property}`,
                                  value:
                                    variable.valuesByMode[
                                      Object.keys(variable.valuesByMode)[0]
                                    ]
                                });
                                console.log(
                                  `🖋️ Found stroke variable "${variable.name}" on ${scanNode.name}`
                                );
                              }
                            } catch (error) {
                              console.warn(
                                `Could not access stroke variable ${variableRef.id}`
                              );
                            }
                          }
                        }
                      }
                    });
                  }

                  // 4. Recursively scan children
                  if ("children" in scanNode && scanNode.children) {
                    scanNode.children.forEach(child =>
                      scanNodeForVariables(child)
                    );
                  }
                } catch (error) {
                  console.warn(
                    `Error scanning variables in node ${scanNode.name ||
                      scanNode.type}:`,
                    error
                  );
                }
              };

              // Scan this node and all its children for variables
              scanNodeForVariables(node);
            } catch (nodeError) {
              console.warn(
                `Error processing node ${node.name || "unknown"}:`,
                nodeError
              );
              // Continue with next node instead of crashing
            }
          }

          // Create safe currentFile data structure with manual copying to avoid array length errors
          const safeFills = [];
          const safeText = [];
          const safeEffects = [];
          const safeStrokes = [];
          const safeComponents = [];
          const safeVariables = [];

          // Manual copying to avoid slice() errors
          if (Array.isArray(usedStyles.fills)) {
            for (let i = 0; i < usedStyles.fills.length; i++) {
              if (usedStyles.fills[i]) safeFills.push(usedStyles.fills[i]);
            }
          }
          if (Array.isArray(usedStyles.text)) {
            for (let i = 0; i < usedStyles.text.length; i++) {
              if (usedStyles.text[i]) safeText.push(usedStyles.text[i]);
            }
          }
          if (Array.isArray(usedStyles.effects)) {
            for (let i = 0; i < usedStyles.effects.length; i++) {
              if (usedStyles.effects[i])
                safeEffects.push(usedStyles.effects[i]);
            }
          }
          if (Array.isArray(usedStyles.strokes)) {
            for (let i = 0; i < usedStyles.strokes.length; i++) {
              if (usedStyles.strokes[i])
                safeStrokes.push(usedStyles.strokes[i]);
            }
          }
          if (Array.isArray(usedComponents)) {
            for (let i = 0; i < usedComponents.length; i++) {
              if (usedComponents[i]) safeComponents.push(usedComponents[i]);
            }
          }
          if (Array.isArray(usedVariables)) {
            for (let i = 0; i < usedVariables.length; i++) {
              if (usedVariables[i]) safeVariables.push(usedVariables[i]);
            }
          }

          const currentFile = {
            name: fileName || "Unknown File",
            fills: safeFills,
            text: safeText,
            effects: safeEffects,
            strokes: safeStrokes,
            components: safeComponents,
            variables: safeVariables
          };

          console.log("=== COLLECTION RESULTS ===");
          const analysisScope =
            figma.currentPage.selection.length > 0
              ? "selected elements"
              : "entire page";
          console.log(`Used elements in ${analysisScope}:`);
          console.log(`  Fills: ${safeFills.length} styles found`);
          console.log(`  Strokes: ${safeStrokes.length} styles found`);
          console.log(`  Text: ${safeText.length} styles found`);
          console.log(`  Effects: ${safeEffects.length} styles found`);
          console.log(
            `  Components: ${safeComponents.length} components found`
          );
          console.log(`  Variables: ${safeVariables.length} variables found`);

          console.log("Target library contains:");
          console.log(`  Fills: ${targetLibrary.fills?.length || 0} total`);
          console.log(`  Text: ${targetLibrary.text?.length || 0} total`);
          console.log(`  Effects: ${targetLibrary.effects?.length || 0} total`);
          console.log(
            `  Components: ${targetLibrary.components?.length || 0} total`
          );
          console.log(
            `  Variables: ${targetLibrary.variables?.length || 0} total`
          );

          console.log("Starting design system analysis...");
          console.log("Input data validation:");
          console.log("  currentFile keys:", Object.keys(currentFile || {}));
          console.log(
            "  targetLibrary keys:",
            Object.keys(targetLibrary || {})
          );
          console.log(
            "  currentFile components:",
            currentFile.components.length
          );
          console.log(
            "  currentFile styles total:",
            currentFile.fills.length +
              currentFile.text.length +
              currentFile.effects.length +
              currentFile.strokes.length
          );

          let analysisResult;
          try {
            analysisResult = analyzeDesignSystemUsage(
              currentFile,
              targetLibrary
            );
          } catch (analysisError) {
            console.error("❌ CRITICAL ERROR during analysis:", analysisError);
            console.error("Stack trace:", analysisError.stack);

            // Create a safe fallback result
            analysisResult = {
              designSystemLibrary: targetLibrary?.name || "Unknown Library",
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
                  colors: [],
                  typography: [],
                  effects: []
                }
              },
              recommendations: [
                `Analysis failed: ${analysisError.message ||
                  "Unknown error"}. Please try selecting different elements or check the design system library.`
              ]
            };
          }

          console.log("📤 Sending analysis results to UI:");
          console.log("  - Overall Usage:", analysisResult.overallUsage);
          console.log(
            "  - Components Found:",
            analysisResult.categories.components.total
          );
          console.log("  - Violations:", analysisResult.outsideDesignSystem);

          figma.ui.postMessage({
            type: "analysis-complete",
            result: analysisResult,
            availableLibraries: savedLibraries.map(lib => ({
              name: lib.name,
              index: savedLibraries.indexOf(lib)
            }))
          });

          console.log("✅ Analysis message sent to UI successfully");
        } catch (error) {
          console.error("Analysis error:", error);
          figma.ui.postMessage({
            type: "analysis-error",
            message: "Failed to analyze design system usage: " + error.message
          });
        }
      })();
    }

    // Navigate to specific element
    if (msg.type === "navigate-to-element") {
      (async function() {
        try {
          const node = figma.getNodeById(msg.nodeId);
          if (node) {
            // Focus on the element in Figma
            figma.currentPage.selection = [node];
            figma.viewport.scrollAndZoomIntoView([node]);

            figma.notify(`Focused on: ${msg.elementName || node.name}`);
          } else {
            figma.notify(
              "Element not found. It may have been deleted or moved."
            );
          }
        } catch (error) {
          console.error("Error navigating to element:", error);
          figma.notify("Error navigating to element");
        }
      })();
    }

    if (msg.type === "navigate-to-variable") {
      (async function() {
        try {
          const variable = figma.variables.getVariableById(msg.variableId);
          if (variable) {
            // Try to open the variables panel and focus on this variable
            figma.notify(
              `Variable: ${msg.variableName} - Open Variables panel (right sidebar) to view and use this variable`
            );
          } else {
            figma.notify(
              "Variable not found. It may have been deleted or moved."
            );
          }
        } catch (error) {
          console.error("Error navigating to variable:", error);
          figma.notify("Error navigating to variable");
        }
      })();
    }

    // Initialize the app
    if (msg.type === "run-app") {
      if (
        figma.currentPage.selection.length === 0 &&
        msg.selection === "user"
      ) {
        figma.notify(`Select some layers, then try running again!`, {
          timeout: 2000
        });

        // If the user hasn't selected anything, show the empty state.
        figma.ui.postMessage({
          type: "show-empty-state"
        });

        return;
      } else {
        let nodes = null;
        let firstNode = [];

        // Determine whether we scan the page for the user,
        // or use their selection
        if (msg.selection === "user") {
          nodes = figma.currentPage.selection;
          firstNode.push(figma.currentPage.selection[0]);
        } else if (msg.selection === "page") {
          nodes = figma.currentPage.children;
          firstNode.push(nodes[0]);
        }

        // Maintain the original tree structure so we can enable
        // refreshing the tree and live updating errors.
        originalNodeTree = nodes;

        // Show the preloader until we're ready to render content.
        figma.ui.postMessage({
          type: "show-preloader"
        });

        // Fetch the ignored errors and libraries from client storage
        const ignoredErrorsPromise = figma.clientStorage.getAsync(documentUUID);
        const librariesPromise = figma.clientStorage.getAsync("libraryKey");

        Promise.all([ignoredErrorsPromise, librariesPromise]).then(
          async ([ignoredErrors, libraries]) => {
            if (ignoredErrors && ignoredErrors.length) {
              figma.ui.postMessage({
                type: "fetched storage",
                storage: ignoredErrors
              });
            }

            if (libraries && libraries.length) {
              figma.ui.postMessage({
                type: "library-imported-from-storage",
                message: libraries
              });
            }

            // Load current file's comprehensive design system data
            try {
              console.log("=== LOADING COMPREHENSIVE DESIGN SYSTEM DATA ===");
              const paintStylesData = await getLocalPaintStyles();
              const textStylesData = await getLocalTextStyles();
              const effectStylesData = await getLocalEffectStyles();
              const componentsData = await getLocalComponents();
              const variablesData = await getLocalVariables();

              const currentLibraryData = {
                name: figma.root.name,
                fills: paintStylesData,
                text: textStylesData,
                effects: effectStylesData,
                components: componentsData,
                variables: variablesData,
                styles:
                  paintStylesData.length +
                  textStylesData.length +
                  effectStylesData.length,
                componentsCount: componentsData.length,
                variablesCount: variablesData.length
              };

              // Send comprehensive current design system data to UI
              figma.ui.postMessage({
                type: "current-library-loaded",
                library: currentLibraryData,
                message: `Loaded ${currentLibraryData.styles} styles, ${currentLibraryData.componentsCount} components, ${currentLibraryData.variablesCount} variables from current file`
              });

              console.log(
                `✅ Loaded current design system: ${currentLibraryData.styles} styles, ${currentLibraryData.componentsCount} components, ${currentLibraryData.variablesCount} variables`
              );
            } catch (error) {
              console.error(
                "❌ Error loading current design system data:",
                error
              );
            }

            async function findRemoteStyles() {
              const currentPage = figma.currentPage;

              const allNodes = currentPage.findAllWithCriteria({
                types: [
                  "TEXT",
                  "FRAME",
                  "COMPONENT",
                  "RECTANGLE",
                  "ELLIPSE",
                  "INSTANCE",
                  "VECTOR",
                  "LINE"
                ]
              });

              const nodes = [];
              for (let i = 0; i < allNodes.length; i++) {
                const node = allNodes[i];
                // Check for remote styles
                if (
                  node.fillStyleId ||
                  node.strokeStyleId ||
                  (node.type === "TEXT" && node.textStyleId) ||
                  node.effectStyleId
                ) {
                  nodes.push(node);
                }
              }

              for (const node of nodes) {
                if (node.fillStyleId) {
                  const styleId = node.fillStyleId;

                  if (typeof styleId !== "symbol") {
                    // Check if the style with the given styleId already exists in the usedRemoteStyles.fills array
                    const existingStyle = usedRemoteStyles.fills.find(
                      style => style.id === styleId
                    );

                    if (existingStyle) {
                      // If the style exists, update the count and consumers properties
                      existingStyle.count += 1;
                      existingStyle.consumers.push(node);
                    } else {
                      // If the style does not exist, create a new style object and push it to the usedRemoteStyles.fills array
                      const style = figma.getStyleById(styleId);

                      // Prevents against broken image fills.
                      if (style === null) {
                        return;
                      }

                      let currentFill = determineFill(node.fills);
                      let nodeFillType = node.fills[0].type;
                      let cssSyntax = null;

                      if (nodeFillType === "SOLID") {
                        cssSyntax = currentFill;
                      } else if (
                        nodeFillType !== "SOLID" &&
                        nodeFillType !== "VIDEO" &&
                        nodeFillType !== "IMAGE"
                      ) {
                        cssSyntax = gradientToCSS(node.fills[0]);
                      }

                      usedRemoteStyles.fills.push({
                        id: node.fillStyleId,
                        type: "fill",
                        paint: style.paints[0],
                        name: style.name,
                        count: 1,
                        consumers: [node],
                        fillColor: cssSyntax
                      });
                    }
                  }
                }

                if (node.strokeStyleId) {
                  const styleId = node.strokeStyleId;
                  if (typeof styleId !== "symbol") {
                    // Check if the stroke style with the given styleId already exists in the usedRemoteStyles.strokes array
                    const existingStyle = usedRemoteStyles.strokes.find(
                      style => style.id === styleId
                    );

                    if (existingStyle) {
                      // If the stroke style exists, update the count and consumers properties
                      existingStyle.count += 1;
                      existingStyle.consumers.push(node);
                    } else {
                      // If the stroke style does not exist, create a new style object and push it to the usedRemoteStyles.strokes array
                      const style = figma.getStyleById(styleId);

                      let nodeFillType = style.paints[0].type;
                      let cssSyntax = null;

                      if (nodeFillType === "SOLID") {
                        cssSyntax = determineFill(style.paints);
                      } else if (
                        nodeFillType !== "IMAGE" &&
                        nodeFillType !== "VIDEO"
                      ) {
                        cssSyntax = gradientToCSS(node.strokes[0]);
                      }

                      usedRemoteStyles.strokes.push({
                        id: node.strokeStyleId,
                        type: "stroke",
                        paint: style.paints[0],
                        name: style.name,
                        count: 1,
                        consumers: [node],
                        fillColor: cssSyntax
                      });
                    }
                  }
                }

                if (node.type === "TEXT" && node.textStyleId) {
                  const styleId = node.textStyleId;
                  if (typeof styleId !== "symbol") {
                    // Check if the text style with the given styleId already exists in the usedRemoteStyles.text array
                    const existingStyle = usedRemoteStyles.text.find(
                      style => style.id === styleId
                    );

                    if (existingStyle) {
                      // If the text style exists, update the count and consumers properties
                      existingStyle.count += 1;
                      existingStyle.consumers.push(node);
                    } else {
                      // If the text style does not exist, create a new style object and push it to the usedRemoteStyles.text array
                      const style = figma.getStyleById(styleId);

                      usedRemoteStyles.text.push({
                        id: node.textStyleId,
                        type: "text",
                        name: style.name,
                        description: style.description,
                        key: style.key,
                        count: 1,
                        consumers: [node],
                        style: {
                          fontStyle: style.fontName.style,
                          fontSize: style.fontSize,
                          textDecoration: style.textDecoration,
                          letterSpacing: style.letterSpacing,
                          lineHeight: style.lineHeight,
                          paragraphIndent: style.paragraphIndent,
                          paragraphSpacing: style.paragraphSpacing,
                          fontFamily: style.fontName.family,
                          textAlignHorizontal: style.textAlignHorizontal,
                          textAlignVertical: style.textAlignVertical,
                          textAutoResize: style.textAutoResize,
                          textCase: style.textCase
                        }
                      });
                    }
                  }
                }

                if (node.effectStyleId) {
                  const styleId = node.effectStyleId;
                  if (typeof styleId !== "symbol") {
                    // Check if the effect style with the given styleId already exists in the usedRemoteStyles.effects array
                    const existingStyle = usedRemoteStyles.effects.find(
                      style => style.id === styleId
                    );

                    if (existingStyle) {
                      // If the effect style exists, update the count and consumers properties
                      existingStyle.count += 1;
                      existingStyle.consumers.push(node);
                    } else {
                      // If the effect style does not exist, create a new style object and push it to the usedRemoteStyles.effects array
                      const style = figma.getStyleById(styleId);

                      usedRemoteStyles.effects.push({
                        id: node.effectStyleId,
                        type: "effect",
                        effects: style.effects,
                        name: style.name,
                        count: 1,
                        consumers: [node]
                      });
                    }
                  }
                }
              }

              // console.log("Remote styles:", usedRemoteStyles);
            }

            await findRemoteStyles();

            const groupConsumersByType = consumers => {
              const groupedConsumers = {};

              for (let i = 0; i < consumers.length; i++) {
                const consumer = consumers[i];
                let nodeType = consumer.type;
                let nodeId = consumer.id;

                if (!groupedConsumers[nodeType]) {
                  groupedConsumers[nodeType] = [];
                }

                groupedConsumers[nodeType].push(nodeId);
              }

              return groupedConsumers;
            };

            // Function to apply groupConsumersByType to the global styles library
            const applyGroupingToLibrary = globalStylesLibrary => {
              return Object.fromEntries(
                Object.entries(globalStylesLibrary).map(([key, value]) => {
                  // Check if the value is an array (i.e., styles)
                  if (Array.isArray(value)) {
                    // Apply the groupConsumersByType function to the styles
                    const stylesWithGroupedConsumers = value.map(style => {
                      const groupedConsumers = groupConsumersByType(
                        style.consumers
                      );
                      return Object.assign({}, style, { groupedConsumers });
                    });
                    return [key, stylesWithGroupedConsumers];
                  } else {
                    // For non-array properties, copy the original value
                    return [key, value];
                  }
                })
              );
            };

            // Organize the array alphabtically
            usedRemoteStyles.fills.sort((a, b) => a.name.localeCompare(b.name));
            usedRemoteStyles.text.sort((a, b) => a.name.localeCompare(b.name));
            usedRemoteStyles.strokes.sort((a, b) =>
              a.name.localeCompare(b.name)
            );
            usedRemoteStyles.effects.sort((a, b) =>
              a.name.localeCompare(b.name)
            );

            const libraryWithGroupedConsumers = applyGroupingToLibrary(
              usedRemoteStyles
            );

            figma.ui.postMessage({
              type: "remote-styles-imported",
              message: libraryWithGroupedConsumers
            });

            const updateLocalStylesLibrary = async () => {
              const paintStylesData = await getLocalPaintStyles();
              const textStylesData = await getLocalTextStyles();
              const effectStylesData = await getLocalEffectStyles();
              const componentsData = await getLocalComponents();
              const variablesData = await getLocalVariables();
              const totalStyles =
                effectStylesData.length +
                textStylesData.length +
                paintStylesData.length;
              const totalComponents = componentsData.length;
              const totalVariables = variablesData.length;

              const localStyles = {
                name: "Local Styles",
                effects: effectStylesData,
                fills: paintStylesData,
                text: textStylesData,
                components: componentsData,
                variables: variablesData,
                styles: totalStyles,
                componentsCount: totalComponents,
                variablesCount: totalVariables
              };

              // Update the global variable
              localStylesLibrary = localStyles;

              // Send the updated libraries array to the UI layer
              figma.ui.postMessage({
                type: "local-styles-imported",
                message: localStyles
              });
            };

            // Wait for the localStylesLibrary to be updated
            await updateLocalStylesLibrary();

            // Find all the variables in the page.
            async function findVariables() {
              const currentPage = figma.currentPage;

              const allNodes = currentPage.findAllWithCriteria({
                types: [
                  "TEXT",
                  "BOOLEAN_OPERATION",
                  "FRAME",
                  "COMPONENT",
                  "COMPONENT_SET",
                  "GROUP",
                  "SECTION",
                  "STAR",
                  "RECTANGLE",
                  "POLYGON",
                  "ELLIPSE",
                  "INSTANCE",
                  "VECTOR",
                  "LINE"
                ]
              });

              const nodes = [];
              for (let i = 0; i < allNodes.length; i++) {
                const node = allNodes[i];
                if (node.boundVariables) {
                  nodes.push(node);
                }
              }

              const isNotEmpty = obj => {
                return Object.keys(obj).length !== 0;
              };

              // Check each node for variables
              for (const node of nodes) {
                // Check to see if the node has any variables being used.
                if (isNotEmpty(node.boundVariables)) {
                  // console.log(node.boundVariables);

                  const boundVariables = node.boundVariables;

                  // Loop through all the variables on this node.
                  const boundVariableKeys = Object.keys(boundVariables);
                  for (let i = 0; i < boundVariableKeys.length; i++) {
                    const key = boundVariableKeys[i];
                    const variableObject = boundVariables[key];
                    let variableId;
                    let isFill = false;

                    // Some boundVariable objects have slightly different syntax
                    // depending on how they're used, so the variable id may deeper
                    // in the object, so we check for that here.

                    if (key === "fills") {
                      // Use the first fill since variables are only one fill in length.
                      variableId = variableObject[0].id;
                      isFill = true;
                    } else if (key === "componentProperties") {
                      // We may need a loop if components can have multiple properties
                      variableId = variableObject["Has Items"].id;
                    } else {
                      // All other variable types
                      variableId = variableObject.id;
                    }

                    // Check if a variable already exists in the variablesInUse array
                    const existingVariable = variablesInUse.variables.find(
                      variable => variable.id === variableId
                    );

                    if (existingVariable) {
                      // If the variable exists, update the count and consumers properties
                      existingVariable.count += 1;
                      existingVariable.consumers.push(node);
                    } else {
                      try {
                        // If the variable does not exist, create a new variable object and push it to the variablesInUse fills array
                        const variable = figma.variables.getVariableById(
                          variableId
                        );

                        // console.log(variable);

                        if (variable === null) {
                          return;
                        }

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

                        if (isFill === true) {
                          if (typeof node.fills === "symbol") {
                            return;
                          }
                          let currentFill = determineFill(node.fills);
                          let nodeFillType = node.fills[0].type;
                          let cssSyntax = null;

                          if (nodeFillType === "SOLID") {
                            cssSyntax = currentFill;
                          } else if (
                            nodeFillType !== "SOLID" &&
                            nodeFillType !== "VIDEO" &&
                            nodeFillType !== "IMAGE"
                          ) {
                            cssSyntax = gradientToCSS(node.fills[0]);
                          }

                          const capitalizedHexValue = currentFill
                            .toUpperCase()
                            .replace("#", "");

                          variablesInUse.variables.push({
                            id: variableId,
                            resolvedType: variable.resolvedType,
                            type: typeLabel,
                            name: variable.name,
                            description: variable.description,
                            key: variable.key,
                            count: 1,
                            collectionId: variable.variableCollectionId,
                            valuesByMode: variable.valuesByMode,
                            consumers: [node],
                            value: capitalizedHexValue,
                            cssSyntax: cssSyntax
                          });
                        } else {
                          let formattedValue;

                          if (variable.valuesByMode[firstKey] === true) {
                            formattedValue = "True";
                          } else if (
                            variable.valuesByMode[firstKey] === false
                          ) {
                            formattedValue = "False";
                          } else {
                            formattedValue = variable.valuesByMode[firstKey];
                          }

                          variablesInUse.variables.push({
                            id: variableId,
                            resolvedType: variable.resolvedType,
                            type: typeLabel,
                            name: variable.name,
                            description: variable.description,
                            key: variable.key,
                            count: 1,
                            collectionId: variable.variableCollectionId,
                            valuesByMode: variable.valuesByMode,
                            consumers: [node],
                            value: formattedValue,
                            cssSyntax: null
                          });
                        }
                      } catch (err) {
                        return;
                      }
                    }
                  }
                }
              }
            }

            findVariables().then(() => {
              const groupConsumersByType = consumers => {
                const groupedConsumers = {};

                for (let i = 0; i < consumers.length; i++) {
                  const consumer = consumers[i];
                  let nodeType = consumer.type;
                  let nodeId = consumer.id;

                  if (!groupedConsumers[nodeType]) {
                    groupedConsumers[nodeType] = [];
                  }

                  groupedConsumers[nodeType].push(nodeId);
                }

                return groupedConsumers;
              };

              // Function to apply groupConsumersByType to the global variable library
              const applyGroupingToLibrary = variablesLibrary => {
                return Object.fromEntries(
                  Object.entries(variablesLibrary).map(([key, value]) => {
                    // Check if the value is an array
                    if (Array.isArray(value)) {
                      // Apply the groupConsumersByType function to the variables
                      const variablesWithGroupedConsumers = value.map(
                        variable => {
                          const groupedConsumers = groupConsumersByType(
                            variable.consumers
                          );
                          return Object.assign({}, variable, {
                            groupedConsumers
                          });
                        }
                      );
                      return [key, variablesWithGroupedConsumers];
                    } else {
                      // For non-array properties, copy the original value
                      return [key, value];
                    }
                  })
                );
              };

              // Organize the array alphabtically
              variablesInUse.variables.sort((a, b) =>
                a.name.localeCompare(b.name)
              );
              colorVariables = [];
              numbervariables = [];
              for (let i = 0; i < variablesInUse.variables.length; i++) {
                const variable = variablesInUse.variables[i];
                if (variable.type === "color") {
                  colorVariables.push(variable);
                } else if (variable.type === "number") {
                  numbervariables.push(variable);
                }
              }

              variablesWithGroupedConsumers = applyGroupingToLibrary(
                variablesInUse
              );

              // Let the UI know we're done and send the
              // variables back to be displayed.
              // figma.ui.postMessage({
              //   type: "variables-imported",
              //   message: variablesWithGroupedConsumers
              // });
              // console.log(variablesWithGroupedConsumers);
            });

            // Now that libraries are available, call lint with libraries and localStylesLibrary, then send the message
            figma.ui.postMessage({
              type: "step-1",
              message: serializeNodes(nodes),
              errors: lint(firstNode, libraries)
            });
          }
        );

        figma.clientStorage.getAsync("storedActivePage").then(result => {
          if (result.length) {
            figma.ui.postMessage({
              type: "fetched active page",
              storage: result
            });
          }
        });

        figma.clientStorage.getAsync("storedRadiusValues").then(result => {
          if (result.length) {
            borderRadiusArray = JSON.parse(result);
            borderRadiusArray = borderRadiusArray.sort((a, b) => a - b);

            figma.ui.postMessage({
              type: "fetched border radius",
              storage: result
            });
          }
        });
      }
    }

    function determineType(node, libraries) {
      switch (node.type) {
        case "SLICE":
        case "GROUP": {
          // Groups styles apply to their children so we can skip this node type.
          let errors = [];
          return errors;
        }
        case "BOOLEAN_OPERATION":
        case "VECTOR": {
          return lintVectorRules(node, libraries);
        }
        case "POLYGON":
        case "STAR":
        case "ELLIPSE": {
          return lintShapeRules(node, libraries);
        }
        case "FRAME": {
          return lintFrameRules(node, libraries);
        }
        case "SECTION": {
          return lintSectionRules(node, libraries);
        }
        case "INSTANCE":
        case "RECTANGLE": {
          return lintRectangleRules(node, libraries);
        }
        case "COMPONENT": {
          return lintComponentRules(node, libraries);
        }
        case "COMPONENT_SET": {
          // Component Set is the frame that wraps a set of variants
          // the variants within the set are still linted as components (lintComponentRules)
          // this type is generally only present where the variant is defined so it
          // doesn't need as many linting requirements.
          return lintVariantWrapperRules(node, libraries);
        }
        case "TEXT": {
          return lintTextRules(node, libraries);
        }
        case "LINE": {
          return lintLineRules(node, libraries);
        }
        default: {
          // Do nothing
        }
      }
    }

    function lintComponentRules(node, libraries) {
      let errors = [];

      // Example of how we can make a custom rule specifically for components
      // if (node.remote === false) {
      //   errors.push(
      //     createErrorObject(node, "component", "Component isn't from library")
      //   );
      // }

      newCheckFills(
        node,
        errors,
        libraries,
        localStylesLibrary,
        usedRemoteStyles,
        colorVariables
      );
      checkRadius(node, errors, borderRadiusArray);
      newCheckEffects(
        node,
        errors,
        libraries,
        localStylesLibrary,
        usedRemoteStyles
      );
      newCheckStrokes(
        node,
        errors,
        libraries,
        localStylesLibrary,
        usedRemoteStyles
      );

      return errors;
    }

    function lintVariantWrapperRules(node, libraries) {
      let errors = [];

      // checkFills(node, errors);
      newCheckFills(
        node,
        errors,
        libraries,
        localStylesLibrary,
        usedRemoteStyles,
        colorVariables
      );

      return errors;
    }

    function lintLineRules(node, libraries) {
      let errors = [];

      newCheckStrokes(
        node,
        errors,
        libraries,
        localStylesLibrary,
        usedRemoteStyles
      );
      newCheckEffects(
        node,
        errors,
        libraries,
        localStylesLibrary,
        usedRemoteStyles
      );

      return errors;
    }

    function lintFrameRules(node, libraries) {
      let errors = [];

      // checkFills(node, errors);
      newCheckFills(
        node,
        errors,
        libraries,
        localStylesLibrary,
        usedRemoteStyles,
        colorVariables
      );
      newCheckStrokes(
        node,
        errors,
        libraries,
        localStylesLibrary,
        usedRemoteStyles
      );
      checkRadius(node, errors, borderRadiusArray);
      newCheckEffects(
        node,
        errors,
        libraries,
        localStylesLibrary,
        usedRemoteStyles
      );

      return errors;
    }

    function lintSectionRules(node, libraries) {
      let errors = [];

      newCheckFills(
        node,
        errors,
        libraries,
        localStylesLibrary,
        usedRemoteStyles,
        colorVariables
      );
      // For some reason section strokes aren't accessible via the API yet.
      // checkStrokes(node, errors);
      checkRadius(node, errors, borderRadiusArray);

      return errors;
    }

    function lintTextRules(node, libraries) {
      let errors = [];

      checkType(node, errors, libraries, localStylesLibrary, usedRemoteStyles);
      newCheckFills(
        node,
        errors,
        libraries,
        localStylesLibrary,
        usedRemoteStyles,
        colorVariables
      );

      newCheckEffects(
        node,
        errors,
        libraries,
        localStylesLibrary,
        usedRemoteStyles
      );
      newCheckStrokes(
        node,
        errors,
        libraries,
        localStylesLibrary,
        usedRemoteStyles
      );

      return errors;
    }

    function lintRectangleRules(node, libraries) {
      let errors = [];

      newCheckFills(
        node,
        errors,
        libraries,
        localStylesLibrary,
        usedRemoteStyles,
        colorVariables
      );
      checkRadius(node, errors, borderRadiusArray);
      newCheckStrokes(
        node,
        errors,
        libraries,
        localStylesLibrary,
        usedRemoteStyles
      );
      newCheckEffects(
        node,
        errors,
        libraries,
        localStylesLibrary,
        usedRemoteStyles
      );

      return errors;
    }

    function lintVectorRules(node, libraries) {
      let errors = [];

      // This can be enabled by the user in settings.
      if (lintVectors === true) {
        newCheckFills(
          node,
          errors,
          libraries,
          localStylesLibrary,
          usedRemoteStyles,
          variablesWithGroupedConsumers
        );
        newCheckStrokes(
          node,
          errors,
          libraries,
          localStylesLibrary,
          usedRemoteStyles
        );
        newCheckEffects(
          node,
          errors,
          libraries,
          localStylesLibrary,
          usedRemoteStyles
        );
      }

      return errors;
    }

    function lintShapeRules(node, libraries) {
      let errors = [];

      newCheckFills(
        node,
        errors,
        libraries,
        localStylesLibrary,
        usedRemoteStyles,
        colorVariables
      );
      newCheckStrokes(
        node,
        errors,
        libraries,
        localStylesLibrary,
        usedRemoteStyles
      );
      newCheckEffects(
        node,
        errors,
        libraries,
        localStylesLibrary,
        usedRemoteStyles
      );

      return errors;
    }
  } catch (globalError) {
    console.error("❌ CRITICAL ERROR in message handler:", globalError);
    console.error("Message type:", msg?.type || "unknown");
    console.error("Stack trace:", globalError.stack);

    // Send error to UI
    try {
      figma.ui.postMessage({
        type: "analysis-error",
        message: `Critical error: ${globalError.message ||
          "Unknown error"}. Please try again or contact support.`
      });
    } catch (sendError) {
      console.error("Failed to send error message:", sendError);
    }
  }
};
