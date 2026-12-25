/// Customer-facing status text for a passenger trip.
String? customerTripStatusMessage(String status) {
  switch (status) {
    case 'started':
      return 'तुमचा प्रवास सुरू झाला आहे.';
    case 'completed':
      return 'प्रवास यशस्वीरित्या पूर्ण झाला! ग्राहकाने प्रवासाची पुष्टी केली आहे.';
    default:
      return null;
  }
}
