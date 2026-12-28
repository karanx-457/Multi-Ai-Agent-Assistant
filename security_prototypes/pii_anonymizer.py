from presidio_analyzer import AnalyzerEngine, PatternRecognizer
from presidio_anonymizer import AnonymizerEngine
import json
from time import time
from pprint import pprint


text_to_anonymize = "His name is Mr. Karan and his phone number is 7498-039-955"

analyzer = AnalyzerEngine()
s_time = time()
analyzer_results = analyzer.analyze(text=text_to_anonymize, language='en')
e_time = time()
print(f"Total time: {round(e_time-s_time, 4)} sec.")

pprint(analyzer_results)

# Initialize the engine:
engine = AnonymizerEngine()

# Invoke the anonymize function with the text analyzer results coming from presidio-analyzer
# Operators to get the anonymization output:
s_time = time()
result = engine.anonymize(
    text=text_to_anonymize, analyzer_results=analyzer_results
)
e_time = time()
print(f"Total time: {round(e_time-s_time, 4)} sec. ")
print("De-identified text")
print(result.text)

titles_list = [
    "Sir",
    "Ma'am",
    "Mr.",
    "Mrs.",
    "Ms.",
    "Miss",
    "Dr.",
    "Professor",
    "Prof.",
    "san"
]

titles_recognizer = PatternRecognizer(supported_entity="TITLE", deny_list=titles_list)

analyzer = AnalyzerEngine()
s_time = time()
analyzer.registry.add_recognizer(titles_recognizer)
e_time = time()
print(f"Total time: {round(e_time-s_time, 4)} sec. ")

s_time = time()
analyzer_results = analyzer.analyze(text=text_to_anonymize, language='en')
e_time = time()
print(f"Total time: {round(e_time-s_time, 4)} sec.")
pprint(analyzer_results)

s_time = time()
result = engine.anonymize(
    text=text_to_anonymize, analyzer_results=analyzer_results
)
e_time = time()
print(f"Total time: {round(e_time-s_time, 4)} sec.")
print("De-identified text")
print(result.text)

texts = ["Hi support, I can't log in! My account username is 'karanchaudhari11' . Every time I try, it says 'invalid credentials'.\ Please reset my password, You can reach me at (749) 803-9955 or karanc@example.com", 
         " My name is Suryansh Raj Kumar Shahi and I am a Indian citizen. My phone number is 7559389087 and my email address is s30067471@gmail.com",
         " Last time Mr. Dnyandip Vijay Sukhadeve visited us was on board of Ms. Maseera Khan from India",
         "Mr. Karan did one last attempt to learn the Indian filmography from Miss Shristee Shahi and use its input to talk with Dr. Suryansh Shahi",
         "Material science expert Dr. Dnyandip Vijay Sukhadeve met our specialist Prof. Karan Chaudhari to evaluate the feasibility of the approach."
         "This text does not contain PII information and therefore should not be marked as so."]

for text in texts:
    s_time = time()
    print("\nInitial text:")
    print(text)
    analyzer_results = analyzer.analyze(text=text, language='en')
    print("Analysis result:")
    pprint("analyzer_results")
    result = engine.anonymize(text=text, analyzer_results=analyzer_results)
    print(f"Total time (analysis & anonymization): {round(e_time-s_time, 4)} sec.")


    for text in texts:
        s_time = time()
        print("\nInitial text:")
        print(text)
        analyzer_results = analyzer.analyze(text=text, language='en',
                 entities= ["PERSON", "TITLE", "EMAIL_ADDRESS", "PHONE_NUMBER"])
        print("Analysis result:")
        pprint(analyzer_results)
        result = engine.anonymize(text=text, analyzer_results=analyzer_results)
        print("De-identified text")
        print(result.text)
        e_time = time()
print(f"Total time (analysis & anonymization): {round(e_time-s_time, 4)} sec.")