import { textShadow } from './../node_modules/react-native-css-interop/src/runtime/native/resolvers/text-shadow';
// styles/auth.styles.ts
import { COLORS } from "@/constants/theme";
import { StyleSheet, Dimensions } from "react-native";

const { width, height } = Dimensions.get("window");

export const styles = StyleSheet.create({
  container: {
    flex: 1,
    backgroundColor: COLORS.background,
  },
  brandSection: {
    alignItems: "center",
    marginTop: height * 0.08,
  },
  logoContainer: {
    width: 60,
    height: 30,
    justifyContent: "center",
    alignItems: "center",
    marginBottom: "auto",
  },
  appName: {
    fontSize: 39,
    fontWeight: "700",
    fontFamily: "JetBrainsMono-Medium",
    color: COLORS.primary,
    letterSpacing: 0.5,
    marginBottom: 8,
    marginTop:8
  },
  tagline: {
    fontSize: 16,
    color: COLORS.grey,
    letterSpacing: 1,
    textTransform: "lowercase",
    marginBottom: height * 0.01,
  },
  illustrationContainer: {
    flex: 1,
    justifyContent: "center",
    alignItems: "center",
    paddingHorizontal: 20,
  },
  illustration: {
    width: width * 0.49,
    height: width * 0.49,
    maxHeight: 280,
    marginBottom:-30
  },
  loginSection: {
    width: "100%",
    paddingHorizontal: 24,
    paddingBottom: 0,
    alignItems: "center",
  },
  googleButton: {
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "center",
    backgroundColor: COLORS.white,
    paddingVertical: 10,
    paddingHorizontal: 10,
    borderRadius: 24,
    marginBottom: 10,
    width: "100%",
    maxWidth: 250,
    shadowColor: "#000",
    shadowOffset: {
      width: 0,
      height: 2,
    },
    shadowOpacity: 0.15,
    shadowRadius: 12,
    elevation: 5,
  },
  googleIconContainer: {
    width: 24,
    height: 24,
    justifyContent: "center",
    alignItems: "center",
    marginRight: 12,
  },
  googleButtonText: {
    fontSize: 16,
    fontWeight: "500",
    color:COLORS.surfacelight,
  },
  googleButtonText2: {
    fontSize: 16,
    fontWeight: "500",
    color:COLORS.surface,
  },
  termsText: {
    textAlign: "center",
    fontSize: 12,
    color: COLORS.grey,
    maxWidth: 280,
  },

  //// 

  buttonStyle1: {
    width: 110,
    textAlign: "center",
    fontSize: 12,
    color: "#FFF", // Ensure text color is visible on solid background
     // Set solid background color
    borderWidth: 1,
    borderColor: COLORS.secondary, // Match border with background
    paddingVertical: 8,
    borderRadius: 50,
    alignSelf: "center",
  },
  
  disabledButton: {
    borderWidth: 1,
    borderColor: "#00F",
    opacity: 0.5,
  },
  buttonText: {
    textAlign: "center",
    fontSize: 16,
    color: COLORS.grey,
    fontWeight:"600",
    letterSpacing: 1.2
  },


  ///

textInput1:{
    width: "100%",
    height: 40,
    borderWidth: 1,
    borderColor: COLORS.grey,
    borderRadius: 5,
    paddingHorizontal: 10,
    marginTop: height * 0.01,
    marginBottom:height * 0.01
},
textInput2:{
  width: "80%",
  height: 40,
  borderWidth: 1,
  borderColor: COLORS.grey,
  borderRadius: 5,
  paddingHorizontal: 10,
  marginTop: height * 0.01,
  marginBottom:height * 0.01
},
picker: {
    width: "100%",
    height: 55,
    borderWidth: 1,
    borderColor: COLORS.grey,
    borderRadius: 5,
    paddingHorizontal: 10,
    //marginTop: height * 0.01,
    //marginBottom:height * 0.01,
    fontSize: 14, // 調整字體大小
    textAlign: "left",
},

user_container: {
  flex: 1,
  padding: 20,
  justifyContent: 'center',
  alignItems: 'center',
  backgroundColor: '#f4f4f4',
  marginBottom: 20,
},
card: {
  padding: 10,
  borderRadius: 10,
  backgroundColor: 'white',
  flexShrink: 0,
},
title: {
  fontSize: 28,
  fontWeight: 'bold',
  textAlign: 'center',
},
input: {
  fontSize:18,
  borderWidth: 1,
  borderColor: '#ccc',
  padding: 10,
  borderRadius: 8,
  marginTop: 5,
},
disabledInput: {
  fontSize:18,
  borderWidth: 1,
  borderColor: '#ccc',
  backgroundColor: '#e0e0e0',
  padding: 10,
  borderRadius: 8,
  marginTop: 5,
},
button: {
  marginTop: 15,
  borderRadius: 8,
},
logoutButton: {
  marginTop: 20,
  alignSelf: 'center',
},
loaderContainer: {
  flex: 1,
  justifyContent: 'center',
  alignItems: 'center',
},
center: { 
  flex: 1, 
  justifyContent: 'center', 
  alignItems: 'center' 
},
subTitle: { 
  fontSize: 18, 
  fontWeight: 'bold',
   marginVertical: 8 
  },
userRow: {
  flexDirection: 'row',
  alignItems: 'center',
  justifyContent: 'space-between',
  marginBottom: 8,
  paddingHorizontal: 8,
},
rowText: { 
  flex: 1, 
  fontSize: 14, 
  color: "black",
},
pickerContainer: {
  borderWidth: 1,
  borderColor: "#ccc",
  borderRadius: 4,
  marginBottom: 12,
},
user_picker: {
  height: 50,
  width: '100%',
},
closeButton: {
  fontSize: 30,
  position: 'absolute',
  top: 0,
  right: 0,
  backgroundColor: '#ffffff', // 白底
  borderRadius: 10,
  padding: 2,
},

});