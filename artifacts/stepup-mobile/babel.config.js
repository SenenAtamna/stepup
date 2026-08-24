module.exports = function (api) {
  api.cache(true);
  return {
    presets: [["babel-preset-expo", { unstable_transformImportMeta: true }]],
    // Reanimated 4 delegates worklet compilation to react-native-worklets.
    // Without this plugin web/native startup fails before React can mount.
    plugins: ["react-native-worklets/plugin"],
  };
};
