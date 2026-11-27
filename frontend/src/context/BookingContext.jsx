import {
  createContext,
  useContext,
  useCallback,
  useEffect,
  useMemo,
  useState,
} from "react";

const BookingContext = createContext(null);

const initialBooking = {
  location: null,
  society: null,

  address: {
    tower: "",
    flatNumber: "",
    landmark: "",
  },

  vehicle: null,
  package: null,

  schedule: {
    date: null,
    time: null,
  },

  paymentMethod: null,

  promoCode: null,
  appliedOffer: null,

  databaseBookingId: null,

  bookingId: null,

  washer: null,

  status: "draft",
};

export function BookingProvider({ children }) {
  const [booking, setBooking] = useState(() => {
    try {
      const savedBooking =
        localStorage.getItem("carWashBooking");

      return savedBooking
        ? JSON.parse(savedBooking)
        : initialBooking;
    } catch (error) {
      console.error(
        "Unable to load booking:",
        error
      );

      return initialBooking;
    }
  });

  useEffect(() => {
    try {
      if (booking === initialBooking) {
        localStorage.removeItem("carWashBooking");
        return;
      }

      localStorage.setItem(
        "carWashBooking",
        JSON.stringify(booking)
      );
    } catch (error) {
      console.error(
        "Unable to save booking:",
        error
      );
    }
  }, [booking]);

  const updateBooking = useCallback((data) => {
    setBooking((previous) => ({
      ...previous,
      ...data,
    }));
  }, []);

  const updateAddress = useCallback((data) => {
    setBooking((previous) => ({
      ...previous,

      address: {
        ...previous.address,
        ...data,
      },
    }));
  }, []);

  const updateSchedule = useCallback((data) => {
    setBooking((previous) => ({
      ...previous,

      schedule: {
        ...previous.schedule,
        ...data,
      },
    }));
  }, []);

  const setWasher = useCallback((washer) => {
    setBooking((previous) => ({
      ...previous,
      washer,
    }));
  }, []);

  const updateStatus = useCallback((status) => {
    setBooking((previous) => ({
      ...previous,
      status,
    }));
  }, []);

  const resetBooking = useCallback(() => {
    setBooking(initialBooking);

    localStorage.removeItem(
      "carWashBooking"
    );
  }, []);

  const value = useMemo(() => ({
    booking,
    updateBooking,
    updateAddress,
    updateSchedule,
    setWasher,
    updateStatus,
    resetBooking,
  }), [booking, updateBooking, updateAddress, updateSchedule, setWasher, updateStatus, resetBooking]);

  return (
    <BookingContext.Provider value={value}>
      {children}
    </BookingContext.Provider>
  );
}

export function useBooking() {
  const context =
    useContext(BookingContext);

  if (!context) {
    throw new Error(
      "useBooking must be used inside BookingProvider"
    );
  }

  return context;
}

export default BookingContext;
