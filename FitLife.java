import java.util.Scanner;
import java.io.*;
import java.nio.file.*;
import java.util.Locale;

public class FitLife {

    static final double GST = 0.18;
    static Scanner sc = new Scanner(System.in);

    // Plan class
    static class Plan {
        int id;
        String name, category;
        double fee;
        int slots;

        Plan(int id, String name, String category,
             double fee, int slots) {
            this.id = id;
            this.name = name;
            this.category = category;
            this.fee = fee;
            this.slots = slots;
        }

        public String toString() {
            return id + "  " + name + "  " + category
                    + "  Rs." + fee + "  " + slots;
        }
    }

    // Person class
    static class Person {
        String name;

        Person(String name) {
            this.name = name;
        }
    }

    // Abstract Member class
    static abstract class Member extends Person {

        Member(String name) {
            super(name);
        }

        abstract double getDiscountRate();

        final String getMemberName() {
            return name;
        }
    }

    // Student class
    static class Student extends Member {
        Student(String name) {
            super(name);
        }

        double getDiscountRate() {
            return 0.15;
        }

        public String toString() {
            return "Student: " + name;
        }
    }

    // Corporate class
    static class Corporate extends Member {
        Corporate(String name) {
            super(name);
        }

        double getDiscountRate() {
            return 0.10;
        }

        public String toString() {
            return "Corporate: " + name;
        }
    }

    // Billable interface
    interface Billable {
        double calculateTotal();
    }

    // Custom checked exceptions
    static class PlanNotFoundException extends Exception {
        PlanNotFoundException(String msg) {
            super(msg);
        }
    }

    static class SlotsNotAvailableException extends Exception {
        SlotsNotAvailableException(String msg) {
            super(msg);
        }
    }

    // Custom stack for undo operation
    static class ItemStack {
        int[] planIndex = new int[100];
        int[] quantity = new int[100];
        int top = -1;

        void push(int index, int qty) {
            if (top < 99) {
                top++;
                planIndex[top] = index;
                quantity[top] = qty;
            }
        }

        void pop() {
            if (top >= 0) {
                top--;
            }
        }

        boolean isEmpty() {
            return top == -1;
        }

        int getTopIndex() {
            return planIndex[top];
        }

        int getTopQuantity() {
            return quantity[top];
        }
    }

    // Enrolment class
    static class Enrolment implements Billable {

        static int counter = 0;

        String enrolmentId;
        int token;
        Member member;

        int[] planIndex = new int[100];
        int[] quantity = new int[100];
        int count = 0;

        double subtotal, discount, gst, total;

        Enrolment(Member member) {
            this.member = member;
            counter++;
            enrolmentId = "GYM" + counter;
            token = counter;
        }

        // Recursive subtotal calculation
        double recursiveSubtotal(int i, Plan[] plans) {
            if (i == count) {
                return 0;
            }

            return plans[planIndex[i]].fee * quantity[i]
                    + recursiveSubtotal(i + 1, plans);
        }

        // Calculate bill
        public double calculateTotal() {
            subtotal = recursiveSubtotal(0, plans);

            discount = subtotal *
                    member.getDiscountRate();

            double discountedAmount = subtotal - discount;

            gst = discountedAmount * GST;

            total = discountedAmount + gst;

            return total;
        }

        // Overloaded method
        void addPlan(int index, int qty) {
            planIndex[count] = index;
            quantity[count] = qty;
            count++;
        }

        void addPlan(int index) {
            addPlan(index, 1);
        }

        public String toString() {
            return enrolmentId + " - " + member;
        }
    }

    // Initial gym plans
    static Plan[] plans = {
        new Plan(101, "Monthly Gym", "Gym", 1200, 30),
        new Plan(102, "Quarterly Gym", "Gym", 3200, 20),
        new Plan(103, "Yoga Batch", "Yoga", 900, 25),
        new Plan(104, "Zumba Batch", "Dance", 1000, 20),
        new Plan(105, "Personal Training", "Premium", 4500, 5),
        new Plan(106, "Swimming Monthly", "Pool", 1800, 15)
    };

    static Enrolment[] enrolments = new Enrolment[500];
    static int enrolmentCount = 0;

    // Safe integer input
    static int readInt(String message) {
        while (true) {
            System.out.print(message);

            try {
                return Integer.parseInt(sc.nextLine().trim());
            } catch (NumberFormatException e) {
                System.out.println("Invalid input! Enter a number.");
            }
        }
    }

    // Find plan
    static int findPlan(int id)
            throws PlanNotFoundException {

        for (int i = 0; i < plans.length; i++) {
            if (plans[i].id == id) {
                return i;
            }
        }

        throw new PlanNotFoundException(
                "Plan ID " + id + " does not exist.");
    }

    // Display plan list
    static void viewPlans() {

        System.out.println("\n--------- FITLIFE PLANS ---------");

        System.out.println("ID\tName\t\tFee\tSlots\tStatus");

        for (Plan p : plans) {

            String status = (p.slots < 10) ? "LOW" : "OK";

            System.out.println(
                p.id + "\t" + p.name + "\tRs."
                + p.fee + "\t" + p.slots + "\t" + status
            );
        }
    }

    // New enrolment
    static void newEnrolment() {

        try {
            System.out.print("\nEnter member name: ");
            String name = sc.nextLine().trim();

            if (name.isEmpty()) {
                System.out.println("Name cannot be empty.");
                return;
            }

            System.out.print("Enter type (S = Student, C = Corporate): ");
            char type = sc.nextLine().trim().toUpperCase().charAt(0);

            Member member;

            if (type == 'S') {
                member = new Student(name);
            } else if (type == 'C') {
                member = new Corporate(name);
            } else {
                System.out.println("Invalid member type!");
                return;
            }

            Enrolment e = new Enrolment(member);
            ItemStack stack = new ItemStack();

            viewPlans();

            while (true) {

                int id = readInt(
                    "\nEnter plan ID (-1 = Undo, 0 = Finish): ");

                if (id == 0) {
                    break;
                }

                if (id == -1) {

                    if (!stack.isEmpty()) {
                        stack.pop();
                        e.count--;

                        System.out.println("Last plan removed.");
                    } else {
                        System.out.println("Nothing to undo.");
                    }

                    continue;
                }

                try {
                    int index = findPlan(id);

                    int qty = readInt("Enter quantity: ");

                    if (qty <= 0) {
                        System.out.println(
                            "Quantity must be positive.");
                        continue;
                    }

                    stack.push(index, qty);
                    e.addPlan(index, qty);

                } catch (PlanNotFoundException ex) {
                    System.out.println(ex.getMessage());
                }
            }

            if (e.count == 0) {
                System.out.println("No plans selected.");
                return;
            }

            // Validate all selected plans before changing slots
            int[] required = new int[plans.length];

            for (int i = 0; i < e.count; i++) {
                required[e.planIndex[i]] += e.quantity[i];
            }

            // Nested try block
            try {
                for (int i = 0; i < plans.length; i++) {

                    if (required[i] > plans[i].slots) {
                        throw new SlotsNotAvailableException(
                            "Not enough slots for " + plans[i].name);
                    }
                }

                // Commit only after all checks pass
                for (int i = 0; i < plans.length; i++) {
                    plans[i].slots -= required[i];
                }

                enrolments[enrolmentCount++] = e;

                // Print bill
                printBill(e);

                // Try-with-resources
                try (BufferedWriter bw = Files.newBufferedWriter(
                    Path.of("AI_LOG.txt"),
                    StandardOpenOption.CREATE,
                    StandardOpenOption.APPEND)) {

                    bw.write("Enrolment completed: "
                            + e.enrolmentId);
                    bw.newLine();
                }

            } catch (SlotsNotAvailableException ex) {
                System.out.println(ex.getMessage());
                System.out.println(
                    "Enrolment rejected. Slots unchanged.");
            }

        } catch (Exception ex) {
            System.out.println("Error: " + ex.getMessage());
        } finally {
            System.out.println("\nEnrolment process completed.");
        }
    }

    // Print bill
    static void printBill(Enrolment e) {

        System.out.println("\n========== FITLIFE BILL ==========");

        System.out.println("Enrolment ID: " + e.enrolmentId);
        System.out.println("Token Number: " + e.token);

        if ((e.token & 1) == 1) {
            System.out.println("Trainer Group: A");
        } else {
            System.out.println("Trainer Group: B");
        }

        System.out.println("Member: " + e.member);

        System.out.println("\nPlan Details:");

        for (int i = 0; i < e.count; i++) {

            Plan p = plans[e.planIndex[i]];

            System.out.println(
                p.name + " x " + e.quantity[i]
                + " = Rs."
                + (p.fee * e.quantity[i])
            );
        }

        e.calculateTotal();

        System.out.printf(Locale.US,
            "\nSubtotal: Rs.%.2f", e.subtotal);

        System.out.printf(Locale.US,
            "\nDiscount: Rs.%.2f", e.discount);

        System.out.printf(Locale.US,
            "\nGST (18%%): Rs.%.2f", e.gst);

        System.out.printf(Locale.US,
            "\nFinal Total: Rs.%.2f\n", e.total);

        System.out.println("==================================");
    }

    // View old bill
    static void viewBill() {

        System.out.print("\nEnter Enrolment ID: ");
        String id = sc.nextLine().trim();

        boolean found = false;

        for (int i = 0; i < enrolmentCount; i++) {

            if (enrolments[i].enrolmentId.equalsIgnoreCase(id)) {

                printBill(enrolments[i]);
                found = true;
                break;
            }
        }

        if (!found) {
            System.out.println("Enrolment not found!");
        }
    }

    // Daily report
    static void report() {

        double revenue = 0;
        int[] popularity = new int[plans.length];

        for (int i = 0; i < enrolmentCount; i++) {

            Enrolment e = enrolments[i];

            revenue += e.total;

            for (int j = 0; j < e.count; j++) {
                popularity[e.planIndex[j]] += e.quantity[j];
            }
        }

        int popularIndex = -1;

        for (int i = 0; i < plans.length; i++) {

            if (popularIndex == -1 ||
                popularity[i] > popularity[popularIndex]) {

                popularIndex = i;
            }
        }

        System.out.println("\n======= DAILY REPORT =======");

        System.out.println(
            "Total Enrolments: " + enrolmentCount);

        System.out.printf(Locale.US,
            "Total Revenue: Rs.%.2f\n", revenue);

        if (enrolmentCount > 0 && popularity[popularIndex] > 0) {
            System.out.println(
                "Most Popular Plan: "
                + plans[popularIndex].name);
        } else {
            System.out.println("Most Popular Plan: None");
        }

        System.out.println("============================");
    }

    // Main menu
    public static void main(String[] args) {

        int choice;

        do {

            System.out.println("\n====== FITLIFE GYM ======");
            System.out.println("1. View Plan List");
            System.out.println("2. New Enrolment");
            System.out.println("3. View Bill");
            System.out.println("4. Enrolment Report");
            System.out.println("5. Exit");

            choice = readInt("Enter your choice: ");

            switch (choice) {

                case 1:
                    viewPlans();
                    break;

                case 2:
                    newEnrolment();
                    break;

                case 3:
                    viewBill();
                    break;

                case 4:
                    report();
                    break;

                case 5:
                    System.out.println("Thank you for using FitLife!");
                    break;

                default:
                    System.out.println("Invalid choice!");
            }

        } while (choice != 5);

        sc.close();
    }
}